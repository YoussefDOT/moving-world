#!/bin/sh
# four outfits from four sides: tools/people/turn.sh [scene] [scale] -> shots/people/ff01.png ff23.png
cd "$(dirname "$0")/../.."; S=${1:-stand}; Z=${2:-420}
for i in 0 1 2 3; do node tools/people/look.mjs shots/people/l$i.png $i $S 180,130,90,0 $Z 1 >/dev/null & done; wait
cd shots/people; for i in 0 1 2 3; do ffmpeg -v error -y -i l$i.png -vf "untile=1x4,tile=4x1" f$i.png; done
ffmpeg -v error -y -i f0.png -i f1.png -filter_complex vstack ff01.png; ffmpeg -v error -y -i f2.png -i f3.png -filter_complex vstack ff23.png; rm -f f[0-3].png l[0-3].png
