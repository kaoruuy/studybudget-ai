# StudyBudget AI

留学生向けのReact + Express + PostgreSQL + Prisma + Gemini家計管理アプリです。

![StudyBudget AIのダッシュボード](./image.png)

## 関連記事

[StudyBudget AIの開発記事（Note）](https://note.com/kaoruuy/n/nfdfa54866dc7)

## Local setup

1. Node.js 22とPostgreSQLを用意します。
2. `npm install`を実行します。
3. `.env.example`を参考に`.env.local`を設定します。
4. 初回だけ`npm run db:deploy`と`npm run db:seed`を実行します。
5. `npm run dev`で起動します。

## Render

`render.yaml`からWebサービスとPostgreSQLを作成し、`GEMINI_API_KEY`と`FIREBASE_SERVICE_ACCOUNT_JSON`をSecretとして設定します。デプロイ時にPrisma migrationとカテゴリseedが実行されます。

初期Prisma migrationは旧Drizzle開発テーブルを削除します。既存データを保持する必要がある環境には適用しないでください。
