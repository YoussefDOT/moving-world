#!/bin/zsh
# tools/qa/tour.sh [port] : photographs every place (36 framed views, 28 while walking, 16 close ones) and lays them out on contact sheets shots/tour_*.jpg
cd "$(dirname "$0")/../.."; P=${1:-5191}
for t in A W B; do node tools/shot.mjs --port $P --urls tools/qa/tours/tour$t.json --timeout 90 --maxlog 8 2>&1 | grep -v "^shots/tour" | cut -c1-400; done
a=($(ls shots/tour/a_*.jpg)); w=($(ls shots/tour/w_*.jpg)); b=($(ls shots/tour/b_*.jpg))
tools/sheet.sh shots/tour_s0.jpg 3 ${a[1,15]}; tools/sheet.sh shots/tour_s2.jpg 3 ${a[16,27]}; tools/sheet.sh shots/tour_s3.jpg 3 ${a[28,36]}
tools/sheet.sh shots/tour_w1.jpg 4 ${w[1,16]}; tools/sheet.sh shots/tour_w2.jpg 4 ${w[17,28]}; tools/sheet.sh shots/tour_b.jpg 4 ${b[@]}
