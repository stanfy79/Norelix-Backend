#!/usr/bin/env bash
set -euo pipefail

export PATH="$PATH:/usr/local/cargo/bin:/root/.cargo/bin"

if [[ -x /opt/zcash-devtool/zcash-devtool ]]; then
    echo "Using cached zcash-devtool binary."
    exit 0
fi

apt-get update
apt-get install -y git clang pkg-config libssl-dev protobuf-compiler cmake util-linux

source_dir=/opt/zcash-devtool/source
if [[ -f "$source_dir/Cargo.toml" ]]; then
    git -C "$source_dir" pull --ff-only
elif [[ -e "$source_dir" ]]; then
    echo "ERROR: Devtool source directory exists but is incomplete: $source_dir" >&2
    exit 2
else
    git clone --depth 1 https://github.com/zcash/zcash-devtool "$source_dir"
fi

if ! command -v cargo >/dev/null 2>&1; then
    echo "ERROR: cargo is missing from PATH inside the Rust container." >&2
    exit 127
fi
echo "Using cargo at: $(which cargo)"

cargo build --manifest-path "$source_dir/Cargo.toml" --release --all-features --locked
cp "$source_dir/target/release/zcash-devtool" /opt/zcash-devtool/zcash-devtool
