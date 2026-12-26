#!/usr/bin/env sh
# Source this file inside DSH-CVR (`source ./env.sh` or `. ./env.sh`)
# to activate the folder-scoped Node v24.24.0 + pnpm@11.28.5 for the current shell only.
# System Node and other directories are never modified.

_dsh_cvr_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE:-$0}")" && pwd)"

if [ -d "$_dsh_cvr_root/.local/opt/node24/bin" ]; then
  export PATH="$_dsh_cvr_root/.local/bin:$_dsh_cvr_root/.local/opt/node24/bin:$PATH"
else
  echo "DSH-CVR env.sh: $_dsh_cvr_root/.local/opt/node24/bin not found." >&2
  return 1 2>/dev/null || exit 1
fi

unset _dsh_cvr_root
