# @bds-utils/cli

Utility CLI tool for Bedrock Dedicated Server

## requirements

- Node.js 22.12.0 or later

## features

- World Settings Editor
  - Toggle experimental features, including custom experiment keys
- Script Permissions Editor
  - Edit allowed script modules in `config/default/permissions.json`
- Level.dat Restorer
- Server Updater
- Server Status
  - Show the version, enabled packs, experiments and allowed script modules, also as JSON
- Addon Manager
  - Add/remove addon to world
  - Detect script modules used by newly enabled packs and offer to add them to `permissions.json`

Each tool also runs without prompts when given options, for scripts and CI: see [Non-interactive use](https://github.com/tutinoko2048/bds-utils#bds-utils).
