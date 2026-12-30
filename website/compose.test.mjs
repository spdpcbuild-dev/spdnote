import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateCompose } from './compose.mjs';
const defaults={version:'0.9.5-beta.1',port:'8080',bind:'127.0.0.1',baseUrl:'',timezone:'Europe/Warsaw',upload:'25',storage:'volume',path:''};
const make=o=>generateCompose({...defaults,...o});
test('safe defaults and exact release tag',()=>{const yaml=make({});assert.match(yaml,/image: ghcr.io\/spdpcbuild-dev\/spdnote:0\.9\.5-beta\.1/);assert.match(yaml,/"127\.0\.0\.1:8080:8080"/);assert.match(yaml,/BASE_URL: "http:\/\/localhost:8080"/);assert.match(yaml,/volumes:\n  spdnote-data:\n$/);});
test('LAN, TLS proxy, host storage and safe literal escape',()=>{const yaml=make({port:'9090',bind:'0.0.0.0',baseUrl:'https://notes.example.test',upload:'100',timezone:'UTC',storage:'bind',path:'/srv/notes $HOME"#'});assert.match(yaml,/0\.0\.0\.0:9090:8080/);assert.match(yaml,/https:\/\/notes\.example\.test/);assert.match(yaml,/MAX_UPLOAD_MB: "100"/);assert.match(yaml,/source: "\/srv\/notes \$\$HOME\\"#"/);assert.doesNotMatch(yaml,/spdnote-data/);});
test('local origin follows changing port',()=>assert.match(make({port:'9999'}),/http:\/\/localhost:9999/));
test('invalid values fail closed',()=>{for(const options of [{port:'0'},{port:'65536'},{port:'1e2'},{bind:'bad'},{baseUrl:'ftp://example.com'},{baseUrl:'https://u:p@example.com'},{baseUrl:'https://example.com/path'},{baseUrl:'https://example.com/?abc'},{timezone:'Bad/Zone'},{upload:'0'},{upload:'1025'},{storage:'x'},{storage:'bind',path:'relative'},{storage:'bind',path:'/'},{storage:'bind',path:'/tmp/\nfoo'}]) assert.throws(()=>make(options));});
