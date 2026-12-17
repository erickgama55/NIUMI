import assert from "node:assert/strict";
import {buildGamificationSnapshot} from "../gamification.mjs";
const now=new Date("2026-12-17T12:00:00");
const rows=[
{id:"m1",kind:"nutricion",createdAt:"2026-12-17T08:00:00"},
{id:"m2",kind:"nutricion",createdAt:"2026-12-17T09:00:00"},
{id:"m3",kind:"nutricion",createdAt:"2026-12-17T10:00:00"},
{id:"w1",kind:"hidratacion",createdAt:"2026-12-17T08:30:00"},
{id:"w2",kind:"hidratacion",createdAt:"2026-12-17T09:30:00"},
{id:"w3",kind:"hidratacion",createdAt:"2026-12-17T10:30:00"},
{id:"w4",kind:"hidratacion",createdAt:"2026-12-17T11:30:00"},
{id:"e1",kind:"ejercicio",createdAt:"2026-12-17T11:00:00"}
];
const result=buildGamificationSnapshot([...rows,rows[0]],{now});
assert.equal(result.awards.filter(x=>x.kind==="nutricion").length,2);
assert.equal(result.awards.filter(x=>x.kind==="hidratacion").length,3);
assert.equal(result.awards.filter(x=>x.kind==="ejercicio").length,1);
assert.equal(result.xp,51);
assert.equal(result.missions.find(x=>x.id==="food").done,true);
assert.equal(result.missions.find(x=>x.id==="recover").done,false);
assert.ok(result.level>=1);
assert.equal(result.weekGoal,3);\nconst mixedProfiles=[...rows,{id:"other-profile",kind:"ejercicio",createdAt:"2026-12-17T11:45:00",profileId:"paty"}];\nconst ownerOnly=buildGamificationSnapshot(mixedProfiles,{now,profileId:"owner"});\nconst patyOnly=buildGamificationSnapshot(mixedProfiles,{now,profileId:"paty"});\nassert.equal(ownerOnly.xp,51);\nassert.equal(patyOnly.xp,20);\nassert.equal(patyOnly.awards.length,1);\nconst legacyOwner=buildGamificationSnapshot([{id:"legacy",kind:"nutricion",createdAt:"2026-12-17T07:00:00"}],{now,profileId:"owner"});\nassert.equal(legacyOwner.xp,8);
console.log("NIÚMI gamification: idempotent records, daily caps, missions, flexible weekly consistency and badges: PASS");
