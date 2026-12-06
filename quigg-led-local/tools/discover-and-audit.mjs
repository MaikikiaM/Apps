#!/usr/bin/env node
// Escáner y auditor CLI local para tiras QUIGG / Tuya / WLED en Wi-Fi LAN
import { discoverLanDevices, sendTuyaLanDps } from '../server/tuya-protocol.mjs';

const args = process.argv.slice(2);
const timeoutArg = Number(args.find((a) => a.startsWith('--timeout='))?.split('=')[1] || 4000);

console.log('=== QuiggLocal · Auditor y Escáner LAN ===');
console.log(`Escuchando broadcasts UDP 6666/6667/7000 durante ${timeoutArg} ms...`);

const devices = await discoverLanDevices(timeoutArg);
if (devices.length === 0) {
  console.log('No se detectaron broadcasts Tuya en este intervalo.');
  console.log('Asegúrate de que la tira esté conectada a tu Wi-Fi 2.4 GHz en la misma subred.');
} else {
  console.log(`Dispositivos detectados (${devices.length}):`);
  console.table(devices);
}

const ip = args.find((a) => a.startsWith('--ip='))?.split('=')[1];
const devId = args.find((a) => a.startsWith('--id='))?.split('=')[1];
const key = args.find((a) => a.startsWith('--key='))?.split('=')[1];
const ver = args.find((a) => a.startsWith('--ver='))?.split('=')[1] || '3.4';
const power = args.find((a) => a.startsWith('--power='))?.split('=')[1];

if (ip && devId && key && power !== undefined) {
  const on = power === 'on' || power === 'true' || power === '1';
  console.log(`Enviando DP 20=${on} a ${ip} (v${ver})...`);
  const res = await sendTuyaLanDps({
    ip,
    deviceId: devId,
    localSecret: key,
    version: ver,
    dps: { 20: on }
  });
  console.log(res);
}
