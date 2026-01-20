# ツクールMV/MZ マッピング & セーブ編集ツール

ツクールMV/MZプロジェクトの**マップ画像書き出し**と**セーブデータ編集**を行うElectronアプリです。

## できること

### マッピング
- マップを1枚ずつPNG出力（A1〜Eタイル/オートタイル/影/テーブル端対応）
- 固定アイテム（ランダム配置ではないイベント画像）をPNG出力
- イベント「場所移動」(code 201) からマップ遷移リンクを可視化
- `png_` / `ogg_` / `m4a_` / `txt_` / `rpgmvp` / `rpgmvo` / `rpgmvm` など暗号化リソースの復号出力

### セーブ編集
- 通常セーブ/メタデータ（`*.rmmzsave` / `*.rpgsave`）の読み込みと書き込み
- 変更前に**自動バックアップ**を作成
- 編集可能項目（通常セーブ）
  - 所持金
  - スイッチ/変数
  - 所持アイテム/武器/防具
  - アクターのレベル/経験値/HP/MP/TP/能力値補正
  - ステート（状態異常）の付与・解除・ターン数
- JSONの直接編集（通常セーブ/メタ両対応）

## 使い方

1. 依存関係をインストール
   ```bash
   npm install
   ```
2. 起動
   ```bash
   npm start
   ```
3. アプリ内でツクールMV/MZの**プロジェクトフォルダ**を選択

## ビルド（Windows）

1. 依存関係をインストール
   ```bash
   npm install
   ```
2. パッケージ作成
   ```bash
   npm run pack:win
   ```
3. 配布用ビルド（署名/公開なし）
   ```bash
   npm run dist:win
   ```

- 出力先: `dist/`

### マップ画像の出力先
- 基本: `アプリ配下/exports/<gameTitle>/`
- Windows等でアプリ配下に書き込めない場合は自動で
  `ユーザーデータ/mzMapping/exports/<gameTitle>/` にフォールバック

### 暗号化リソースの復号出力
- `exports/<gameTitle>/decrypted/` 配下に、`*_` を外したファイル名で書き出します
- 例: `img/tilesets/Foo.png_` → `decrypted/img/tilesets/Foo.png`
- 例: `img/tilesets/Foo.rpgmvp` → `decrypted/img/tilesets/Foo.png`

### セーブファイル
- 対象: `プロジェクト/save/*.rmmzsave` / `プロジェクト/save/*.rpgsave`
- 書き込み時に `*.rmmzsave.bak-YYYYMMDD-HHMMSS` / `*.rpgsave.bak-YYYYMMDD-HHMMSS` 形式でバックアップを作成

### MV特有のフォルダ構成について
- MVプロジェクトは `www` と `save` が同階層にある構成もあります。
- 本ツールは `www` 配下の `data` を自動検出し、`save` フォルダも複数候補から探索します。

## 注意点
- オートタイルのアニメーションは静止フレームで書き出します。
- 変数指定の場所移動は行き先不明のためリンクとして表示のみです。
- JSON編集は強力なので、変更前のバックアップを必ず確認してください。

## 今後の拡張候補
- 現在位置（マップID/座標）編集
- 装備編集
- レベル変更時のHP/MP上限自動補正
