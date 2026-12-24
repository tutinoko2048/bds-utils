# bds-utils

A collection of CLI tools for managing Bedrock Dedicated Server (BDS).

## 🛠️ Tools

### bds-utils

A utility management tool for Bedrock Dedicated Server.

**Features:**

- 🚀 Server Updater - Update or switch the version of Bedrock Dedicated Server ([details](#bds-updater))
- 📦 Addon Manager - Enable/disable addons for worlds
- 🌏 World Settings Editor - Edit world settings and experimental features (custom experiment keys supported)
- 📜 Script Permissions Editor - Edit allowed script modules in `config/default/permissions.json`
- 🔄 Level.dat Restorer - Restore level.dat file from level.dat_old
- 🔎 Server Status - Show the version, enabled packs, experiments and allowed script modules (`--json` for scripts)

**Installation:**

Via npm (requires Node.js 22.12.0 or later):

```bash
npm install -g @bds-utils/cli
```

Or download the executable directly:
https://github.com/tutinoko2048/bds-utils/releases

**Usage:**

```bash
bds-utils
```

With specifying the server path:

```bash
bds-utils -c <path-to-server>
```

Each tool can also be launched directly as a subcommand:

| Command                      | Tool                      |
| ---------------------------- | ------------------------- |
| `bds-utils update`           | Server Updater            |
| `bds-utils addon`            | Addon Manager             |
| `bds-utils world-settings`   | World Settings Editor     |
| `bds-utils permissions`      | Script Permissions Editor |
| `bds-utils restore-leveldat` | Level.dat Restorer        |
| `bds-utils status`           | Server Status             |

To use a tool on a server in another folder, put `-c` before the command: `bds-utils -c <path-to-server> update`.

Run `bds-utils --help` for all commands and options.

**Non-interactive use:**

`addon`, `world-settings`, `permissions` and `restore-leveldat` run without prompts when you give them what to change, so they can run from scripts and CI. Only what you give is changed, and running the same command again changes nothing. Each option can be repeated.

```bash
# allowed_modules in config/default/permissions.json
bds-utils -c <path-to-server> permissions --allow @minecraft/server-net --deny @minecraft/server-ui

# experiments of a world, by their keys in level.dat (Beta APIs is gametest)
bds-utils -c <path-to-server> world-settings --enable gametest --disable voxel_shapes
bds-utils -c <path-to-server> world-settings --education   # --no-education turns it off

# packs of a world, by path or UUID
# (script modules the enabled packs use but permissions.json does not allow are only reported)
bds-utils -c <path-to-server> addon --enable ./server/development_behavior_packs/my_pack --enable <uuid>
bds-utils -c <path-to-server> addon --disable <uuid>

# level.dat of a world, from level.dat_old
bds-utils -c <path-to-server> restore-leveldat --yes
```

- The commands that edit a world use the world in `level-name` of `server.properties`. Choose another with `--world` (`-w`) and the folder name under `worlds/`. `--world` alone only skips the world selection.
- A new server has no world until it starts once, so start it once before using these commands. Stop the server before changing a world: it writes `level.dat` while running and may overwrite your change.
- An experiment key or a module that the tool does not know is written with a warning, so a typo does not go unnoticed.
- `addon` looks for packs in `development_behavior_packs` and `development_resource_packs`, and in `behavior_packs` and `resource_packs` of the world, and finds from there whether a pack is a behavior or resource pack. A path is relative to the directory you run the command in, not to `-c`. A pack that is not enabled yet is added after the enabled packs, and when another version of it is enabled, the version is replaced in place.
- Without these options, the commands open the prompts as before. When there is no terminal to show them in (such as in CI), they exit with a non-zero code instead of waiting for input.

**Server status:**

`status` shows the current state of a server and changes nothing.

```bash
bds-utils -c <path-to-server> status
bds-utils -c <path-to-server> status --json
```

With `--json`, only JSON is written to stdout:

```jsonc
{
  "serverPath": "/path/to/server",
  "version": "1.26.71.1", // null if it was not installed with bds-updater or bds-utils
  "world": {
    // null if the server has no world yet
    "folder": "Bedrock level",
    "name": "Bedrock level",
    "experiments": ["gametest"], // keys of the experiments turned on
    "education": false,
    "behaviorPacks": [
      {
        "uuid": "...",
        "version": "1.0.0", // the version enabled in the world
        // the version in the server folder: null if the pack is not found, as are name and path
        "installedVersion": "1.0.0",
        "name": "My Pack",
        "path": "development_behavior_packs/my_pack",
      },
    ],
    "resourcePacks": [],
  },
  "allowedModules": ["@minecraft/server"],
}
```

The world is chosen in the same way as in the commands above (`--world`).

**Shell completion:**

Tab completion for commands and options is available for bash, zsh, fish and PowerShell.

```bash
# bash
bds-utils complete bash > ~/.local/share/bash-completion/completions/bds-utils

# zsh (the directory must be in your fpath)
bds-utils complete zsh > ~/.zsh/completions/_bds-utils

# fish
bds-utils complete fish > ~/.config/fish/completions/bds-utils.fish
```

```powershell
# PowerShell
bds-utils complete powershell >> $PROFILE
```

The generated script contains the path of the installed `bds-utils`, so generate it again if you move or reinstall it.

---

### bds-updater

A CLI tool for updating Bedrock Dedicated Server.

**Features:**

- Check for the latest BDS version
- Download and install the latest version
- Switch between versions

**Installation:**

Via npm (requires Node.js 22.12.0 or later):

```bash
npm install -g bds-updater
```

Without Node.js, use the [bds-utils](#bds-utils) executable, which includes this updater as `bds-utils update`.

Or using bun:

```bash
bunx bds-updater
```

**Usage:**

Via installed package:

```bash
bds-updater
# or the short alias
bdsup
```

The `bdsup` alias is only available when installed globally (`bunx`/`npx` need the package name `bds-updater`).

Or you can run directly with using bunx as shown above.

**Non-interactive install:**

Give the version to install to skip the version selection. `--yes` (`-y`) also skips every confirmation and accepts the EULA, so it can run from scripts.

```bash
bds-updater stable --yes        # latest stable (`latest` also works)
bds-updater preview --yes       # latest preview
bds-updater 1.21.130.4 --yes    # a specific version (stable or preview)
```

The same options work with `bds-utils update`. If the version is already installed, nothing is done (add `--force` to reinstall). It exits with a non-zero code when the installation fails or the version does not exist.

Installing a version older than the installed one asks for confirmation, because worlds opened with a newer version may not open with an older one. With `--yes` it stops instead; add `--allow-downgrade` to install it anyway. This also applies to `stable` when a newer preview is installed.

**Keeping your own files:**

When switching versions, the files in the server package are overwritten, and the folders in it (such as `behavior_packs`, `resource_packs` and `definitions`) are replaced as a whole, as they hold the server's own data. Put your packs in `worlds/<world>/behavior_packs` and `worlds/<world>/resource_packs`, or in `development_behavior_packs` and `development_resource_packs`: folders that are not in the package are never touched. `allowlist.json`, `permissions.json` and `whitelist.json` are kept, and `server.properties`, `config/default/permissions.json` and `packetlimitconfig.json` are merged: your values stay, and what is new in the package is added.

To keep more files or folders, put `bds-updater.json` in the server folder and list paths relative to the server folder in `keep`. A listed folder is kept with everything in it, and a listed file is left as it is even if it would be merged otherwise. Comments are allowed.

```jsonc
{
  "keep": [
    "bedrock_server_how_to.html",
    "profanity_filter.wlist", // comments are allowed
  ],
}
```

**Endstone:**

If the server folder has `version.txt` or `endstone.toml`, `version.txt` is updated to the installed version in the format [Endstone](https://github.com/EndstoneMC/endstone) uses (for example `26.65` for 1.26.65.1), so that Endstone does not see a stale version.

---

## 📋 License

Licensed under the MIT License.
