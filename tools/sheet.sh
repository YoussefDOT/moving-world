#!/bin/zsh
# tools/sheet.sh out.jpg cols a.jpg b.jpg ... : contact sheet for reviewing shots
out=$1; cols=$2; shift 2; n=$#; rows=$(( (n + cols - 1) / cols )); args=(); f=""; i=0
for a in "$@"; do args+=(-i "$a"); f+="[$i]scale=960:540[v$i];"; i=$((i+1)); done
l=""; for ((k=0;k<n;k++)); do l+="[v$k]"; done
lay=""; for ((k=0;k<n;k++)); do c=$((k%cols)); r=$((k/cols)); lay+="$((c*960))_$((r*540))|"; done
ffmpeg -v error -y "${args[@]}" -filter_complex "${f}${l}xstack=inputs=${n}:layout=${lay%|}:fill=black" -q:v 3 "$out"
