# How the film was made

`networker-data-film.mp4` is drawn frame by frame with three.js in Chrome and scored with a synthesised soundtrack. No stock footage, music or AI-generated images. The voiceover on `networker-minute-film-voice.mp4` is an ElevenLabs voice (Chris).

- `capture.py`, `rects.py`: screenshots of the real app pages (`cloudflare/public`) with sample data, for the phones, live screen and report.
- `font.py`: turns Archivo into 3D letters.
- `web/film.js`: the shots, in order, with their timings and on-screen text. `web/lib.js`: badge, phone, sticker, text.
- `music.py`: the soundtrack, cued to the same timings (120 beats a minute). `HOLDS`, the same list in both files, slows the moments people need to read; it turns the 41-second film into the 63-second `networker-minute-film.mp4`. `shot-times.md` lists its shots.
- `voice.py`: lays a spoken take under the film and lowers the music while someone is talking. It works for a phone recording too.
- `shoot.py`: `stills out.png 8 1.2 5 ...` previews moments, `render` writes frames to video. `go.sh 32 f` renders everything.

To run it, work in a copy of this folder and add what isn't stored here: Python with `playwright imageio-ffmpeg numpy scipy pillow fonttools skia-pathops uharfbuzz`, `ffmpeg.exe`, `dl/font/Archivo.ttf` (Google Fonts), three.js 0.170 in `web/three/` (`build/`, plus `examples/jsm` as `jsm/`), and `web/qrcode.js` and `web/Archivo.ttf`. Run `font.py`, `capture.py` and `rects.py` before `shoot.py`.
