#!/usr/bin/env bash
set -euo pipefail
net=specpilot-ci-$BUILD_NUMBER
img=rahilahmad/specpilot
docker build -t "$net-tools" devops
docker network create "$net"
teardown() {
  for svc in frontend backend ai-service mongo; do docker rm -fv "$net-$svc" >/dev/null 2>&1 || true; done
  docker network rm "$net"
}
trap teardown EXIT
run() { local svc=$1; shift; docker run -d --network "$net" --network-alias "$svc" --name "$net-$svc" "$@"; }
export AI_SERVICE_SECRET=$(openssl rand -hex 48)
export JWT_SECRET=$(openssl rand -hex 48)
export OTP_SECRET=$(openssl rand -hex 48)
run mongo mongo:7 --wiredTigerCacheSizeGB 0.25
run backend -e MONGO_URI=mongodb://mongo:27017/specpilot -e JWT_SECRET -e OTP_SECRET -e AI_SERVICE_SECRET "$img:backend-$BUILD_NUMBER"
run ai-service -e AI_SERVICE_SECRET "$img:ai-service-$BUILD_NUMBER"
run frontend "$img:frontend-$BUILD_NUMBER"
docker run --rm --network "$net" --user "$(id -u):$(id -g)" -v "$PWD/reports:/reports" "$net-tools" python -m pytest -p no:cacheprovider smoke.py --junitxml=/reports/selenium.xml
