#!/usr/bin/env bash
# Bootstrap Gradle Wrapper (macOS/Linux).
# См. bootstrap-wrapper.ps1 для Windows. Нужен JDK 17+.

set -euo pipefail

GRADLE_VERSION="8.14.3"
EXPECTED_SHA256="bd71102213493060956ec229d946beee57158dbd89d0e62b91bca0fa2c5f3531"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$SCRIPT_DIR")"
TMP_DIR="${TMPDIR:-/tmp}"
ZIP="$TMP_DIR/gradle-$GRADLE_VERSION-bin.zip"
DIST="$TMP_DIR/gradle-$GRADLE_VERSION"

if [ ! -f "$ZIP" ]; then
  echo "Скачиваю Gradle $GRADLE_VERSION..."
  curl -sSL "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip" -o "$ZIP"
fi

ACTUAL="$(sha256sum "$ZIP" | cut -d' ' -f1)"
if [ "$ACTUAL" != "$EXPECTED_SHA256" ]; then
  echo "Контрольная сумма не совпадает: $ACTUAL" >&2
  exit 1
fi
echo "Контрольная сумма OK."

rm -rf "$DIST"
unzip -q "$ZIP" -d "$TMP_DIR"

echo "Генерирую wrapper..."
(cd "$ROOT" && "$DIST/gradle-$GRADLE_VERSION/bin/gradle" wrapper \
  --gradle-version "$GRADLE_VERSION" --distribution-type bin)

PROPS="$ROOT/gradle/wrapper/gradle-wrapper.properties"
if ! grep -q "distributionSha256Sum" "$PROPS"; then
  sed -i.bak "s|^distributionUrl=.*|&\ndistributionSha256Sum=$EXPECTED_SHA256|" "$PROPS"
  rm -f "$PROPS.bak"
fi

echo
echo "Готово. Теперь:"
echo "  cd android"
echo "  ./gradlew assembleRelease -PtvchatServer=wss://ВАШ-ВОРКЕР.workers.dev/ws"
