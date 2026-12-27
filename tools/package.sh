#!/bin/sh
# Builds the release files in dist/: get.sh, the small download and its checksum.
set -eu
cd "$(dirname -- "$0")/.."
mkdir -p dist
git ls-files -co --exclude-standard -- extensions tools config greeter assets/fonts assets/lockscreen-cat.png LICENSE |
    grep -vE '^tools/(showcase|cat)/|^extensions/[^/]*/tests/' |
    tar -czf dist/goo-shell.tar.gz --owner=0 --group=0 --numeric-owner --transform 's#^#goo-shell/#' -T -
(cd dist && sha256sum goo-shell.tar.gz > goo-shell.tar.gz.sha256)
cp get.sh dist/
# Installed copies announce a release whose number is higher than this one: bump it before tagging a new release.
echo "release this as: $(sed -n 's/.*"version-name": *"\([^"]*\)".*/\1/p' extensions/goo-shell@local/metadata.json)"
ls -l dist
