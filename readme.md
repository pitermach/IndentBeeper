IndentBeeper is a Hammerspoon spoon which is designed to fill in one of the larger gaps between Mac and Windows programming productivity with a screen reader. Ask a blind developer why they prefer to code on Windows, and chances are one of the main reasons you'll hear most often is that VoiceOver has no way to announce indentation level, something which can be very important especially when dealing with languages that require it like Python. IndentBeeper aims to solve this gap by indicating the indent of the line under the cursor with a sound, with its pitch indicating how indented the line is.

## Hammerspoon 2

There's a version for [Hammerspoon 2](https://github.com/Hammerspoon/Hammerspoon2), which uses JavaScript instead of Lua: `IndentBeeper.spoon2`. Open it from Finder to install it, then add this line to your `init.js` and reload your configuration:
```js
hs.spoons.use("IndentBeeper", { start: true })
```

It generates its tones instead of playing sound files. Each space of indentation raises the pitch by a quarter tone, as in NVDA, and a tab counts as 4 spaces. Past 72 spaces the scale starts again with longer tones. For one tone per indent level instead, or to change the tab width, pass settings like this:
```js
hs.spoons.use("IndentBeeper", { config: { spacesPerStep: 4, tabWidth: 4 }, start: true })
```

The rest of the settings are described at the top of its `init.js`. Use only one of the two versions at a time, or you'll hear two sounds for every change. The instructions below are for the original Hammerspoon.

## Installation

First, download and install Hammerspoon. You can do so either [from their Github](https://github.com/Hammerspoon/hammerspoon/releases/latest), or if you have it installed, through homebrew simply by running "brew install Hammerspoon" in the terminal. Once you have it installed, run it, and follow the prompts to grant accessibility permissions (I also choose to hide the app from the dock here so it stays out of your command-tab switcher)

Once Hammerspoon is installed and configured, navigate into the folder where you cloned this repository with Finder or another file manager, and open "IndentBeeper.spoon" which should cause Hammerspoon to install it into the right place. Finally, from the Hammerspoon menu extra select the open configuration option which should open your default text editor with your init.lua file. To make IndentBeeper work and do its thing, simply add the following 2 lines:
```lua
hs.loadSpoon("IndentBeeper")
spoon.IndentBeeper:start()
```

Save the file, return to the Hammerspoon menu extra but this time click the reload configuration option for your new changes to take effect. And this should be all there is to it!

## Todo

While IndentBeeper already does what it's supposed to, there's a couple of things I'd like to do that were floated around by friends as suggestions:

- [ ] Make number of spaces and tabs for the level of indent configurable. This is already kinda implemented in code.
- [ ] Add an option to configure a folder where sounds are loaded from, to support theming.
- [ ] Add an ability to make an include/exclude list of applications where the script should function

If any of these features sounds like something you'd really want or if you have other cool ideas on how this could be expanded, pull requests and other feature suggestions are welcome!