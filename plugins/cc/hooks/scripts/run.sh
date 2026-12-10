#!/bin/sh
# Run a hook script with Node. An IDE or desktop launcher often starts Claude Code without the
# PATH that a version manager adds in the shell profile, so look in the usual places too.
script="${0%/*}/$1"

newest() {
  ls -d "$@" 2>/dev/null | sort -V | tail -n 1
}

find_node() {
  command -v node 2>/dev/null && return
  for candidate in \
    "$(newest "${NVM_DIR:-$HOME/.nvm}"/versions/node/*/bin/node)" \
    "$(newest "${FNM_DIR:-$HOME/.local/share/fnm}"/node-versions/*/installation/bin/node)" \
    "$(newest "$HOME/Library/Application Support/fnm"/node-versions/*/installation/bin/node)" \
    "$HOME/.volta/bin/node" \
    "$HOME/.asdf/shims/node" \
    "$HOME/.local/share/mise/shims/node"; do
    [ -x "$candidate" ] && echo "$candidate" && return
  done
  for dir in ${CC_AI_STACK_NODE_DIRS-/usr/local/bin /opt/homebrew/bin}; do
    [ -x "$dir/node" ] && echo "$dir/node" && return
  done
  return 1
}

if ! node=$(find_node); then
  echo "cc-ai-stack: node was not found, so the $1 hook did not run (the guard did not run either)." >&2
  echo "Put node on the PATH of the app that starts Claude Code, e.g. link it into /usr/local/bin." >&2
  exit 1
fi

# The format hook starts project tools that need node on PATH themselves.
PATH="$PATH:${node%/*}"
export PATH
exec "$node" "$script"
