## リリース手順

### bds-updater

- updater-coreのpackage.jsonのversionを更新 (推奨: `bun pm version`)
  - updater-cli, updater-executableはこれを参照する
- bun iを実行してロックファイルも更新
- タグ `updater@{version}` を作成
  - `git tag updater@{version}`
  - `git push --tags`
- GitHub Actionでnpmへの公開とリリースの作成、executableのアップロードが動く

### bds-utils

- cliのpackage.jsonのversionを更新 (推奨: `bun pm version`)
- bun iを実行してロックファイルも更新
- commitしてpush
- タグ `utils@{version}` を作成
  - `git tag utils@{version}`
  - `git push --tags`
- GitHub Actionでnpmへの公開とリリースの作成、executableのアップロードが動く

## テスト

### updater-core

- `packages/updater-core` で `bun run test` を実行する
- versions.json とサーバーの zip はローカルの偽サーバーから取るので、ネットワークには出ない
- 取得先は環境変数で差し替えられる。手元で実行ファイルを試すときにも使える
  - `BDS_UPDATER_VERSIONS_URL`: versions.json の URL
  - `BDS_UPDATER_DOWNLOAD_BASE_URL`: zip の取得元。この下の `bin-{win|linux}[-preview]/bedrock-server-{version}.zip` を取りに行く
