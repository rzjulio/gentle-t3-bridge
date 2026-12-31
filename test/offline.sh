#!/bin/sh
set -eu
: "${PI_BIN:?Set PI_BIN to the installed Pi executable}"
: "${GENTLE_PACKAGE_DIR:?Set GENTLE_PACKAGE_DIR to the installed gentle-pi package directory}"
: "${GENTLE_T3_BRIDGE_BIN:?Set GENTLE_T3_BRIDGE_BIN to the built Rust executable}"
case "$(uname -s)" in
  Darwin) exec /usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network-outbound (remote ip))(deny network-inbound (local ip))(deny network-bind (local ip))' node --test "$(dirname "$0")/offline.test.mjs" ;;
  *) echo "The offline probe currently requires the macOS network sandbox." >&2; exit 1 ;;
esac
