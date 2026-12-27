#!/usr/bin/env bash

set -Eeuo pipefail

MODE="${1:?mode required}"
REMOTE_SUDO="${2:?sudo command required}"
BACKEND_REPO_DIR="${3:?backend repository required}"
BACKEND_BRANCH="${4:?backend branch required}"
EXPECTED_COMMIT="${5:-}"
BACKEND_VENV_DIR="${6:?backend virtual environment required}"
BACKEND_RUN_USER="${7:?backend runtime user required}"
BACKEND_CONFIG_PATH="${8:?backend config path required}"
BACKEND_SERVICES="${9:?backend services required}"
FISKALY_INIT="${10:-false}"

read -r -a SUDO <<<"$REMOTE_SUDO"
read -r -a SERVICES <<<"$BACKEND_SERVICES"
GIT=("${SUDO[@]}" -n git -c "safe.directory=${BACKEND_REPO_DIR}" -C "$BACKEND_REPO_DIR")
PYTHON="${BACKEND_VENV_DIR}/bin/python3"
PREVIOUS_COMMIT=""
PHASE="preflight"

remote_log() {
  printf '[remote-deploy] %s\n' "$*"
}

remote_error() {
  printf '[remote-deploy] ERROR: %s\n' "$*" >&2
}

service_status() {
  local unit state
  for unit in "${SERVICES[@]}"; do
    state="$(systemctl is-active "$unit" 2>/dev/null || true)"
    printf 'DEPLOY_SERVICE unit=%s state=%s\n' "$unit" "${state:-unknown}"
  done
}

services_active() {
  local unit
  for unit in "${SERVICES[@]}"; do
    "${SUDO[@]}" -n systemctl is-active "$unit" >/dev/null || return 1
  done
}

install_backend() {
  local metadata_dir
  "${SUDO[@]}" -n chown -R "${BACKEND_RUN_USER}:" "$BACKEND_VENV_DIR"
  for metadata_dir in "$BACKEND_REPO_DIR"/*.egg-info; do
    [[ -d "$metadata_dir" ]] || continue
    "${SUDO[@]}" -n chown -R "${BACKEND_RUN_USER}:" "$metadata_dir"
  done
  "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" "$PYTHON" -m pip install --disable-pip-version-check -e "$BACKEND_REPO_DIR"
}

recover_before_migration() {
  local recovery_status=0
  [[ -n "$PREVIOUS_COMMIT" ]] || return 0
  remote_error "Failure before migration; restoring ${PREVIOUS_COMMIT}"
  "${GIT[@]}" reset --hard "$PREVIOUS_COMMIT" || recovery_status=1
  install_backend || recovery_status=1
  "${SUDO[@]}" -n systemctl start "${SERVICES[@]}" || recovery_status=1
  services_active || recovery_status=1
  if [[ "$recovery_status" -eq 0 ]]; then
    remote_log "Previous backend revision restored and services restarted"
  else
    remote_error "Automatic recovery was incomplete"
  fi
  service_status
}

on_error() {
  local status=$?
  trap - ERR
  remote_error "Deployment failed during phase=${PHASE} status=${status}"
  case "$PHASE" in
    stopping|pulling|installing)
      recover_before_migration
      ;;
    starting|health)
      "${SUDO[@]}" -n systemctl start "${SERVICES[@]}" >/dev/null 2>&1 || true
      service_status
      ;;
    migrating)
      remote_error "Migration began; code and database were not rewound and services remain stopped"
      service_status
      ;;
  esac
  exit "$status"
}

preflight() {
  local status branch unit
  command -v git >/dev/null
  command -v systemctl >/dev/null
  command -v chown >/dev/null
  "${SUDO[@]}" -n true
  "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" true
  [[ -d "$BACKEND_REPO_DIR/.git" ]]
  [[ -x "$PYTHON" ]]
  [[ -f "$BACKEND_CONFIG_PATH" ]]
  "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" test -w "$BACKEND_VENV_DIR"
  "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" "$PYTHON" -m pip --version >/dev/null
  status="$("${GIT[@]}" status --porcelain)"
  [[ -z "$status" ]] || {
    remote_error "Backend checkout is dirty"
    exit 1
  }
  branch="$("${GIT[@]}" branch --show-current)"
  [[ "$branch" == "$BACKEND_BRANCH" ]] || {
    remote_error "Backend branch is ${branch:-detached}; expected ${BACKEND_BRANCH}"
    exit 1
  }
  "${GIT[@]}" remote get-url origin >/dev/null
  "${GIT[@]}" ls-remote --exit-code origin "refs/heads/${BACKEND_BRANCH}" >/dev/null
  if [[ "$FISKALY_INIT" == true ]]; then
    "${SUDO[@]}" -n cmp -s "$BACKEND_CONFIG_PATH" "$BACKEND_CONFIG_PATH.before-fiskaly" || {
      remote_error "Missing or stale server configuration backup"
      exit 1
    }
    "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" test -r "$BACKEND_CONFIG_PATH.fiskaly-ready"
  fi
  for unit in "${SERVICES[@]}"; do
    systemctl cat "$unit" >/dev/null
  done
  printf 'DEPLOY_PREFLIGHT branch=%s commit=%s services=%s\n' \
    "$branch" "$("${GIT[@]}" rev-parse HEAD)" "${#SERVICES[@]}"
}

deploy() {
  trap on_error ERR
  preflight
  PREVIOUS_COMMIT="$("${GIT[@]}" rev-parse HEAD)"

  PHASE="stopping"
  remote_log "Stopping ${#SERVICES[@]} backend services"
  "${SUDO[@]}" -n systemctl stop "${SERVICES[@]}"

  PHASE="pulling"
  # The privacy rewrite changed only development metadata at this exact release.
  # Never join the old history to the sanitized branch.
  if [[ "$BACKEND_BRANCH" == merge-current-state-2 &&
        "$("${GIT[@]}" rev-parse 'HEAD^{tree}')" == e4690b5c63cd004b8a6851a45f74332519495506 ]]; then
    local clean_base=454df671a3aae7deff3d61acb43828f138a332e5
    "${GIT[@]}" fetch origin "$BACKEND_BRANCH"
    "${GIT[@]}" merge-base --is-ancestor "$clean_base" "$EXPECTED_COMMIT"
    "${GIT[@]}" diff --quiet "$PREVIOUS_COMMIT" "$clean_base" -- . \
      ':(exclude).agents/state/' ':(exclude).codex/hooks.json' ':(exclude).gitignore' \
      ':(exclude)app/.kotlin/errors/' ':(exclude)ios/**/xcuserdata/**'
    remote_log "Aligning the verified pre-cleanup release with its sanitized equivalent"
    "${GIT[@]}" checkout --no-overwrite-ignore -B "$BACKEND_BRANCH" "$clean_base"
  fi
  remote_log "Fast-forwarding ${BACKEND_BRANCH}"
  "${GIT[@]}" pull --ff-only origin "$BACKEND_BRANCH"
  [[ "$("${GIT[@]}" rev-parse HEAD)" == "$EXPECTED_COMMIT" ]] || {
    remote_error "Remote commit does not match expected commit ${EXPECTED_COMMIT}"
    false
  }

  PHASE="installing"
  remote_log "Updating editable backend installation and dependencies"
  install_backend

  if [[ "$FISKALY_INIT" == true ]]; then
    "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" "$PYTHON" - "$BACKEND_CONFIG_PATH" <<'PYTHON'
import sys
import yaml
from stustapay.core.config import read_config

try:
    path = sys.argv[1]
    staged = path + ".fiskaly-ready"
    config = read_config(staged).fiskaly.management
    with open(path) as old, open(staged) as new:
        before, after = yaml.safe_load(old), yaml.safe_load(new)
    after["fiskaly"].pop("management")
    if before != after or not config.enabled or config.environments or config.live_pilot:
        raise ValueError()
except Exception:
    sys.exit("Invalid staged Fiskaly initialization")
PYTHON
  fi

  PHASE="migrating"
  remote_log "Applying database migrations"
  "${SUDO[@]}" -n -u "$BACKEND_RUN_USER" "$PYTHON" -m stustapay -c "$BACKEND_CONFIG_PATH" db migrate

  PHASE="starting"
  if [[ "$FISKALY_INIT" == true ]]; then
    "${SUDO[@]}" -n cmp -s "$BACKEND_CONFIG_PATH" "$BACKEND_CONFIG_PATH.before-fiskaly"
    "${SUDO[@]}" -n mv -T "$BACKEND_CONFIG_PATH.fiskaly-ready" "$BACKEND_CONFIG_PATH"
    remote_log "Activated validated Fiskaly management settings"
  fi
  remote_log "Starting backend services"
  "${SUDO[@]}" -n systemctl start "${SERVICES[@]}"

  PHASE="health"
  services_active
  trap - ERR
  printf 'DEPLOY_RESULT commit=%s migration=complete services=active\n' "$EXPECTED_COMMIT"
  service_status
}

case "$MODE" in
  preflight)
    preflight
    ;;
  deploy)
    [[ -n "$EXPECTED_COMMIT" ]] || {
      remote_error "Expected commit is required for deployment"
      exit 1
    }
    deploy
    ;;
  status)
    printf 'DEPLOY_STATUS commit=%s branch=%s\n' \
      "$("${GIT[@]}" rev-parse HEAD 2>/dev/null || printf unknown)" \
      "$("${GIT[@]}" branch --show-current 2>/dev/null || printf unknown)"
    service_status
    ;;
  *)
    remote_error "Unknown mode: ${MODE}"
    exit 1
    ;;
esac
