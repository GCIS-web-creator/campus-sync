# 2026-12-02 CampusSync リリース: 5隻目の探査艦

- 船舶選択に「インペリアル級探査艦」を追加。
- 既存の検証済み・非武装ソースパックと `prepare-imperial-explorer.mjs` を利用し、アップロードされたGLB本体と一致するモデルを生成。
- GLB: 32,544 bytes
- SHA-256: `d652b48119b6706b02b9aece0637bd5a1f807fd2f34d1bd6f564471bdaf0e698`
- 金色の装甲、帯状反射環境、観測センサー、通信ドーム、推進部を利用。砲塔・砲身・ミサイル系パーツは追加しない。
- CIで ship-selection、GLB完全性、Next.jsビルド、Cloudflare Workerビルド、wrangler dry-run、ローカルWorkerのOkinawa STおよびPlanet Civilizationブラウザーテストを確認済み。
- 公式LINEへの送信・通知処理は含めない。
