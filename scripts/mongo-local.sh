#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
umask 077
dir="$PWD/.local/mongo"
mkdir -p "$dir"
mongod --bind_ip 127.0.0.1 --port 27117 --replSet rs0 --dbpath "$dir" --logpath "$dir/mongod.log" --logappend --fork
mongosh --quiet 'mongodb://127.0.0.1:27117/?directConnection=true' --eval '
try { rs.status() } catch(e) {
  if(e.code !== 94) throw e;
  rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27117"}]})
}
for(let i=0;i<60 && !db.hello().isWritablePrimary;i++) sleep(500);
if(!db.hello().isWritablePrimary) throw Error("Local primary unavailable")
'
