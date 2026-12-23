const sampleRate = 44100
const textRoles = ["AXTextField", "AXTextArea"]
const cursorNotifications = ["AXSelectedTextChanged", "AXFocusedUIElementChanged"]
const checkDelaySeconds = 0.03
const retryDelaySeconds = 0.5
const maxRetries = 20
const folder = `${hs.fs.tempDirectory().replace(/\/$/, "")}/IndentBeeper2`

const tones = new Map()
let lastStep = 0
let watchedElement = null
let pendingCheck = null
let pendingRetry = null
let isStarted = false

const IndentBeeper = module.exports = {
	// Settings; change them before start().

	// Spaces per step up in pitch. 1 gives every number of spaces its own tone; set it to your indent size (2, 4...) for one tone per level instead.
	spacesPerStep: 1,
	// How many spaces a tab counts as.
	tabWidth: 4,
	// The tone for no indentation, how many steps make an octave and how many octaves the tones span. By default, as NVDA: A3 (220 Hz) up to A6 (1760 Hz) in quarter tones (24 to the octave), so 72 spaces. 12 gives semitones: a bigger step per space, up to 36 spaces. Beyond the highest tone the scale starts again from the lowest, with longer tones each time round.
	lowestFrequency: 220,
	stepsPerOctave: 24,
	octaves: 3,
	// Length (seconds) and loudness (0 to 1) of each tone; NVDA's defaults.
	toneLength: 0.04,
	volume: 0.21,
	// How much longer (seconds) the tones get each time the scale starts again.
	lapLength: 0.08,

	start,
	stop,
	playIndent
}

// Hammerspoon can only play sound files, so the tones are calculated and written as short WAV files. The tone is modelled on NVDA's beeps: a sine wave doubled and clipped, which flattens its peaks into a brighter tone, lasting a whole number of cycles so it starts and ends at zero without clicking. (NVDA rounds the cycle length down to whole samples, so its higher tones drift and end mid-wave; this works the length out from the exact frequency instead.)
function toneData(frequency, length) {
	const cycles = Math.ceil(length * frequency)
	const sampleCount = Math.floor(cycles * sampleRate / frequency + 0.5) + 1 // includes the final zero
	const step = 2 * Math.PI * frequency / sampleRate
	const dataSize = sampleCount * 2
	const view = new DataView(new ArrayBuffer(44 + dataSize))
	const writeText = (offset, text) => [...text].forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)))
	writeText(0, "RIFF")
	view.setUint32(4, 36 + dataSize, true)
	writeText(8, "WAVEfmt ")
	view.setUint32(16, 16, true)
	view.setUint16(20, 1, true) // PCM
	view.setUint16(22, 1, true) // mono
	view.setUint32(24, sampleRate, true)
	view.setUint32(28, sampleRate * 2, true)
	view.setUint16(32, 2, true)
	view.setUint16(34, 16, true)
	writeText(36, "data")
	view.setUint32(40, dataSize, true)
	for (let i = 0; i < sampleCount; i++) {
		const value = Math.max(-1, Math.min(1, Math.sin(i * step) * 2)) * IndentBeeper.volume
		view.setInt16(44 + i * 2, Math.floor(value * 32767), true)
	}
	return new Uint8Array(view.buffer)
}

function writeTone(path, frequency, length) {
	const file = hs.fs.open(path, "w")
	const written = file.writeBytes(toneData(frequency, length))
	file.close()
	if (!written) throw new Error(`IndentBeeper couldn't write ${path}`)
}

function stepsPerLap() {
	return IndentBeeper.stepsPerOctave * IndentBeeper.octaves + 1
}

// The tone for a step of the scale on a given lap (0 the first time through), made the first time it's needed.
function tone(step, lap) {
	const key = `${lap}-${step}`
	if (!tones.has(key)) {
		const path = `${folder}/${key}.wav`
		writeTone(path, IndentBeeper.lowestFrequency * 2 ** (step / IndentBeeper.stepsPerOctave), IndentBeeper.toneLength + lap * IndentBeeper.lapLength)
		tones.set(key, hs.sound.fromFile(path))
	}
	return tones.get(key)
}

// Made again at every start, in case the settings have changed.
function makeTones() {
	tones.clear()
	if (!hs.fs.exists(folder)) hs.fs.mkdir(folder)
	for (let step = 0; step < stepsPerLap(); step++) tone(step, 0)
}

function currentLine(element) {
	const lineNumber = element.attributeValue("AXInsertionPointLineNumber")
	if (typeof lineNumber !== "number") return null
	try {
		const range = element.parameterizedAttributeValue("AXRangeForLine", lineNumber)
		return range && element.parameterizedAttributeValue("AXStringForRange", range)
	} catch {
		// The text can change between these questions, or the app may not answer; the next cursor movement checks again.
		return null
	}
}

// Columns of indentation: each leading space is one, each leading tab tabWidth. Stops at the first other character, so a line break isn't counted.
function indentColumns(line) {
	let columns = 0
	for (const character of line) {
		if (character === " ") columns++
		else if (character === "\t") columns += IndentBeeper.tabWidth
		else break
	}
	return columns
}

function stepFor(columns) {
	return Math.floor(columns / IndentBeeper.spacesPerStep)
}

// Plays the tone for a number of spaces, e.g. to hear the scale. Past the highest tone, the scale starts again with longer tones.
function playIndent(spaces) {
	const step = stepFor(spaces)
	const sound = tone(step % stepsPerLap(), Math.floor(step / stepsPerLap()))
	sound.stop()
	sound.currentTime = 0
	sound.play()
}

function checkIndent() {
	const element = hs.ax.focusedElement()
	if (!element || !textRoles.includes(element.role)) return
	const line = currentLine(element)
	if (typeof line !== "string") return
	const columns = indentColumns(line)
	const step = stepFor(columns)
	if (step === lastStep) return
	lastStep = step
	playIndent(columns)
}

// Notifications come in bursts; check once, just after.
function scheduleCheck() {
	pendingCheck?.stop()
	pendingCheck = hs.timer.doAfter(checkDelaySeconds, checkIndent)
}

function unwatch() {
	pendingRetry?.stop()
	pendingRetry = null
	if (watchedElement) hs.ax.off(watchedElement, cursorNotifications, scheduleCheck)
	watchedElement = null
}

// An app that has only just launched comes to the front before it can answer, so ask it again until it does.
function listen(app, notifications, retriesLeft) {
	const unanswered = notifications.filter(notification => {
		try {
			hs.ax.on(watchedElement, notification, scheduleCheck)
			return false
		} catch (e) {
			console.debug(`[IndentBeeper] Couldn't watch ${app.name} for ${notification}: ${e.message}`)
			return e.code === "kAXErrorCannotComplete"
		}
	})
	if (unanswered.length && retriesLeft > 0) pendingRetry = hs.timer.doAfter(retryDelaySeconds, () => listen(app, unanswered, retriesLeft - 1))
	scheduleCheck()
}

// Instead of checking several times a second, ask the frontmost app to say when its text cursor moves or its focus changes, and check only then.
function watch(app) {
	unwatch()
	watchedElement = app && hs.ax.applicationElement(app)
	if (watchedElement) listen(app, cursorNotifications, maxRetries)
}

function start() {
	if (isStarted) stop()
	isStarted = true
	makeTones()
	hs.application.on("didActivate", watch)
	watch(hs.application.frontmost())
	return IndentBeeper
}

function stop() {
	isStarted = false
	hs.application.off("didActivate", watch)
	unwatch()
	pendingCheck?.stop()
	pendingCheck = null
	return IndentBeeper
}
