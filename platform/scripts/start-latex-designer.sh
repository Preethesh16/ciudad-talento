#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
model=.cache/latex-model/qwen-coder.gguf
runner=${LLAMA_SERVER:-$(command -v llama-server || true)}
if [[ -z "$runner" && -x /opt/android-studio/plugins/gemini/resources/llamacpp/llama-server ]]; then
  runner=/opt/android-studio/plugins/gemini/resources/llamacpp/llama-server
fi
if [[ ! -x "$runner" ]]; then echo 'Install llama.cpp or set LLAMA_SERVER to the llama-server executable.' >&2; exit 1; fi
mkdir -p .cache/latex-model
digest=cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046
if [[ ! -f "$model" ]]; then
  tmp=$(mktemp .cache/latex-model/download.XXXXXX)
  trap 'rm -f "$tmp"' EXIT
  curl -fL --retry 2 https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf -o "$tmp"
  echo "$digest  $tmp" | sha256sum -c -
  mv "$tmp" "$model"
fi
echo "$digest  $model" | sha256sum -c -
exec "$runner" -m "$model" --alias resume-designer --host 127.0.0.1 --port 4198 --ctx-size 4096 --parallel 1 --threads 4 -ngl 0
