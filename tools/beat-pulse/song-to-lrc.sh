#!/bin/zsh
# song-to-lrc: transcribe a song's vocals into a timed .lrc lyrics file
# for the Beat Pulse visualizer. Runs fully on this Mac (whisper.cpp).
#
# Usage:  song-to-lrc.sh <song file> [language]
#   language: en (default), es, fr, ... or "auto"
# Output: <song name>.lrc next to the song, also copied to the clipboard.

set -euo pipefail

MODEL="${WHISPER_MODEL:-$HOME/.whisper-models/ggml-large-v3-turbo.bin}"
song="${1:-}"
lang="${2:-en}"

if [[ -z "$song" || ! -f "$song" ]]; then
  echo "Usage: song-to-lrc.sh <song file> [language]" >&2
  exit 1
fi
[[ -f "$MODEL" ]] || { echo "Model not found: $MODEL" >&2; exit 1; }

base="${song%.*}"
out="$base.lrc"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "1/3  Preparing audio..."
# 16 kHz mono WAV is what whisper.cpp reads. The filters thin out kick drum
# and cymbals so the voice stands out more.
ffmpeg -nostdin -loglevel error -y -i "$song" \
  -af "highpass=f=120,lowpass=f=7000,dynaudnorm" \
  -ar 16000 -ac 1 -c:a pcm_s16le "$tmp/vocals.wav"

echo "2/3  Listening for lyrics (this takes about a quarter of the song's length)..."
whisper-cli -m "$MODEL" -f "$tmp/vocals.wav" -l "$lang" \
  --suppress-nst --max-len 48 --split-on-word \
  --output-lrc --output-file "$tmp/raw" --no-prints >"$tmp/log" 2>&1 \
  || { cat "$tmp/log" >&2; echo "Transcription failed." >&2; exit 1; }

echo "3/3  Cleaning up..."
# Keep only timed lines with real words: drop the header, music-note-only
# lines and the usual Whisper filler on instrumental parts.
grep -E '^\[[0-9]+:[0-9]{2}' "$tmp/raw.lrc" \
  | grep -viE '\]\s*(♪|\(music\)|\[music\]|thank you for watching|thanks for watching|subtitles by)?\s*$' \
  | sed -E 's/[[:space:]]+$//' > "$out"

echo
cat "$out"
echo
echo "Saved: $out"
if [[ -z "${NO_CLIPBOARD:-}" ]]; then
  pbcopy < "$out"
  echo "Copied to clipboard. Paste it into the Lyrics box in Beat Pulse, then fix any misheard words."
fi
