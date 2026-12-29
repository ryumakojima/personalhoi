# 地図の作り方

`world.py` が設計図（陸の形、山脈、国、地方、都市、名前の部品）。直したいときはここを変える。

```
export MAPWORK=/tmp/mapwork && mkdir -p $MAPWORK
pip install numpy opencv-python-headless
gcc -O3 -march=native -ffast-math -shared -fPIC terrain.c -o $MAPWORK/terrain.so -lm
python3 relief.py      # 高さ、浸食、川、気候、地形の絵（約80秒）
python3 provinces.py   # 州、都市、鉄道 → ../../map.js と ../../map.webp（約100秒）
```

州の番号と名前は、`world.py` を変えると全部変わる。変えたら古いセーブは使えない。

0.8で 6144×3072、プリューラを1つの大陸に作り直した。セーブの置き場所を変えたいときは `save-store.js` の `save4` を次の番号にし、前の版を `old/` に残す。
