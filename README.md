# Motion Studio

レイヤーに分けた2Dイラストを、ブラウザ上で動かすスタジオです。TypeScript、WebGL 2、Web Audio API を使用し、Live2D SDK や外部の音声サービスには依存しません。

**このリポジトリにはキャラクターの原画・パーツ画像・テクスチャアトラスを同梱していません。** 素材がなくてもビルドとリグ・音声処理のテストは実行できます。プレビューには下記の対応素材が必要です。

## 起動

[Vite+](https://viteplus.dev/guide/) の CLI と、WebGL 2 に対応したブラウザを使用します。

```sh
vp install
vp run dev
```

ターミナルに表示されたローカル URL を開きます。素材が未配置の場合は、準備方法の案内が表示されます。

## キャラクター素材の準備

使用権のある素材を、次のどちらかの方法で用意してください。配置後は開発サーバーを再起動します。

- **生成済みの場合**：同じ生成時に出力した `atlas.png` と `atlas.json` を `src/roomwear/` に置きます。PNG は各レイヤーをまとめた画像、JSON は各レイヤーの元の座標と画像内の領域です。
- **原画から生成する場合**：対応するレイヤー分け済みの SVG を `art/source/roomwear.svg` に置き、`vp run art` を実行します。`art/roomwear/` に正面合成画像とパーツ PNG、`src/roomwear/` にアトラスが出力されます。再実行すると生成物を上書きします。

現在のリグは専用のレイヤー ID と座標を前提にしています。任意の立ち絵を自動で分割する機能や、Cubism のモデルを直接読み込む機能はありません。別のキャラクターに合わせるときは、[SVG のグループ ID と切り出し範囲](scripts/roomwear.ts)、[描画順・マスク・変形](src/roomwear/model.ts)、[顔のキーフォーム](src/roomwear/keyforms.ts) を調整してください。

## 操作

- **表情・モーション**：表情を選んでから、うなずき、首かしげ、そよ風などを重ねて再生できます。
- **プレビュー**：ドラッグで顔と視線を操作、右ドラッグで移動、ホイールでズーム。`F` で顔、`0` で全身、`M` でメッシュ表示、`Space` で一時停止・再開します。
- **インスペクタ**：パラメータの固定、髪の物理演算、レイヤーの表示を調整できます。固定した値はダブルクリックで解除します。
- **音声**：「デモ」で母音の動作を確認できます。音声ファイルやマイクに切り替えると、口形や顎、眉、頭の動きが声に連動します。マイクには HTTPS または localhost とブラウザの許可が必要です。音声はブラウザ内で解析し、外部には送信しません。

## 検証とビルド

```sh
vp check
vp test
vp run build
```

原画と生成物がない環境では、実画像を使う正面合成の比較テストのみスキップします。画像を生成した環境では、このテストも実行します。

[CI](.github/workflows/ci.yml) は `master`・`main` への push、Pull Request、手動実行で動きます。GitHub Actions の依存先を検証してから、`vp install --frozen-lockfile` と上記の3コマンドを実行します。

ワークフローを追加したり `uses:` を変更したりした場合は、認証済みの GitHub CLI で次のコマンドを実行し、[actions.lock](.github/workflows/actions.lock) の差分も一緒にコミットしてください。

```sh
gh extension install github/gh-actions-lock  # 初回のみ
gh actions-lock
gh actions-lock --verify
```

## 公開時の注意

`art/`、`public/app/` 以外の `public/` 配下、`src/roomwear/atlas.png` と `src/roomwear/atlas.json` は Git の追跡対象外です。静的ファイルとしてビルド先にコピーされるのは `public/app/` の中身だけです。

**アトラスを置いてビルドすると、表示に必要な画像が `dist/` に含まれます。** `.gitignore` は配信を防ぎません。非公開素材を使った `dist/` は公開せず、公開用のビルドは素材のないクリーンなチェックアウトで作成してください。
