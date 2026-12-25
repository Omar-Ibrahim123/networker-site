N=$1;P=$2
for r in "0 1200 0" "1200 1980 1" "1980 2760 2" "2760 3780 3"; do set -- $r; .venv/Scripts/python.exe shoot.py render $1 $2 $N $P$3.mp4 > $P$3.log 2>&1 & done; wait
tail -n 2 ${P}?.log
for i in 0 1 2 3; do echo "file $P$i.mp4"; done > $P.txt
./ffmpeg.exe -v error -y -f concat -safe 0 -i $P.txt -c copy ${P}_all.mp4 && ./ffmpeg.exe -hide_banner -i ${P}_all.mp4 2>&1 | grep Duration
