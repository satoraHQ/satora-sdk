#!/bin/sh
# Check which rail crates each feature resolves, so a build without a rail stays
# free of its dependencies, and that nothing is gated on `native-rails`.
set -eu
cd "$(dirname "$0")/.."

ARKADE='^(ark-(rs|client|core|grpc|script|delegator|introspector-client|bdk-wallet|fees)|bdk_[a-z]+) v'
SQLITE='^(rusqlite|libsqlite3-sys|sqlx[a-z-]*) v'
BITCOIN='^(esplora-client|electrum-client) v'
failed=0

graph() {
    cargo tree --locked --edges normal,build --prefix none "$@"
}

# expect <profile> <graph> <absent|present> <pattern>
expect() {
    if printf '%s\n' "$2" | grep -qE "$4"; then found=present; else found=absent; fi
    if [ "$found" != "$3" ]; then
        echo "$1: expected $4 to be $3" >&2
        failed=1
    fi
}

# Every feature that is not a rail, so none of them can bring a rail in.
lean=$(graph --no-default-features --features gasless,native-tls,rustls-tls,websocket)
expect "lean" "$lean" present '^reqwest v'
for rail in "$ARKADE" "$SQLITE" "$BITCOIN"; do
    expect "lean" "$lean" absent "$rail"
done

bitcoin=$(graph --no-default-features --features bitcoin,rustls-tls)
expect "bitcoin" "$bitcoin" present '^esplora-client v'
expect "bitcoin" "$bitcoin" absent "$ARKADE"
expect "bitcoin" "$bitcoin" absent "$SQLITE"

sqlite=$(graph --no-default-features --features sqlite,rustls-tls)
expect "sqlite" "$sqlite" present '^rusqlite v'
expect "sqlite" "$sqlite" absent "$ARKADE"
expect "sqlite" "$sqlite" absent "$BITCOIN"

electrum=$(graph --no-default-features --features electrum,rustls-tls)
expect "electrum" "$electrum" present '^electrum-client v'
expect "electrum" "$electrum" present '^esplora-client v'
expect "electrum" "$electrum" absent "$ARKADE"
expect "electrum" "$electrum" absent "$SQLITE"

arkade=$(graph --no-default-features --features arkade,rustls-tls)
expect "arkade" "$arkade" present '^ark-rs v'

# ark-bdk-wallet pulls esplora-client itself, so the crate graph cannot show
# that `arkade` enables `bitcoin`; the feature graph can.
for feature in arkade electrum; do
    enabled=$(cargo tree --locked --no-default-features --features "$feature" \
        --edges features --invert satora-rust-sdk --prefix none)
    expect "$feature" "$enabled" present '^satora-rust-sdk feature "bitcoin"'
done

# `native-rails` is only shorthand for the three rails. Anything gated on it is
# missing from a build that names a rail directly, such as `arkade,gasless`.
# A grep that cannot read a file exits 2, which must not pass for "no match".
no_native_rails() {
    status=0
    grep -Hn "$@" >&2 || status=$?
    case "$status" in
        1) ;;
        0)
            echo 'gate on `arkade`, `bitcoin` or `sqlite`, not `native-rails`' >&2
            failed=1
            ;;
        *)
            echo "the native-rails check could not run: grep exited $status" >&2
            failed=1
            ;;
    esac
}
# With --include, BSD grep skips a directory that does not exist and reports no error.
sources='src tests examples'
for dir in $sources; do
    if [ ! -d "$dir" ]; then
        echo "the native-rails check could not run: $dir is missing" >&2
        failed=1
    fi
done
no_native_rails -r --include='*.rs' 'feature = "native-rails"' $sources
no_native_rails 'feature = "native-rails"' README.md
no_native_rails 'required-features.*"native-rails"' Cargo.toml

exit "$failed"
