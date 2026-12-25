# taleMCP

An MCP server for [TaleSpire](https://store.steampowered.com/app/720620/TaleSpire/). It lets an AI assistant such as Claude build rooms, put dice in the tray, chat and read creatures, using the game's official Symbiote API.

This is an early version. The automated tests use a stand-in for the game; it has **not yet been tested inside TaleSpire itself**.

taleMCP is an unofficial project and is not connected to Bouncyrock Entertainment. It contains no game files.

## What it can do

| Tool | What it does |
|---|---|
| `status` | Shows the connection, campaign, board and mode |
| `find_assets` | Searches your installed tiles, props and creatures |
| `build_room` | Builds a floor with walls and doorways |
| `build_slab` | Builds anything from a list of tiles and props |
| `send_slab` | Puts a saved slab in your hand again |
| `read_selection` | Lists what is inside your selection box |
| `get_selected_creatures` | Reads name, position, HP and stats |
| `get_initiative` | Reads the turn order |
| `put_dice_in_tray` | Puts dice in the tray for you to roll |
| `send_chat` | Sends a message to GMs, the board or the campaign |
| `get_events` | Shows recent chat, dice results, copied slabs and turn changes |

A *slab* is TaleSpire's copy-and-paste text for a group of tiles. Slabs arrive in your hand, and you click to place them. You must be in GM mode.

The official API cannot move creatures, change their stats or place tiles without your click, so taleMCP cannot either.

## Install

You need Windows, TaleSpire and [Node.js](https://nodejs.org) 22 or newer.

1. Download this repository and open a terminal in its folder.
2. Run:

   ```
   npm install
   npm run setup -- --install
   ```

   This creates a private token and copies the Symbiote into TaleSpire's `Symbiotes` folder.
3. Add the server to your MCP client. For Claude Code:

   ```
   claude mcp add --scope user talespire -- node "C:/path/to/taleMCP/src/server.mjs"
   ```

4. In TaleSpire, turn on Symbiotes in the settings. Open a board, open the Symbiotes panel and choose **Claude Bridge**.
5. Start your MCP client and ask it for the TaleSpire status.

If the game is not found, set the `TALESPIRE_DIR` environment variable to its install folder.

## How it works

```
AI assistant  <-- MCP -->  src/server.mjs  <-- WebSocket on 127.0.0.1 -->  Symbiote in TaleSpire
```

- The server listens only on your own PC, and a connection must know the private token in `symbiote/config.js`. Do not share that file.
- The Symbiote runs only the API calls listed at the top of `symbiote/bridge.js`.
- Several assistant windows can be open at once. They share one connection.
- Slabs are saved in the `slabs` folder. If the live connection fails, copy the text from a saved file and press Ctrl+V in TaleSpire.

Chat messages and creature names can come from other players, and your assistant will read them. Check what it wants to do before you approve it.

## Test

```
npm test
```

## Thanks

- [Bouncyrock](https://github.com/Bouncyrock/DumbSlabStats) for the published slab format
- [TaleForge](https://github.com/dustinmmanning-cell/Talespire-Mod) and [citysmith](https://github.com/jchallenger/citysmith) for documenting how tiles are placed

## Licence

MIT. See [LICENSE](LICENSE).
