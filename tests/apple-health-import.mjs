import assert from 'node:assert/strict';
import { parseAppleHealthExport } from '../apple-health-import.mjs';
const xml=`<?xml version="1.0"?><HealthData>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Mi Fitness" startDate="2026-12-14 08:00:00 -0600" endDate="2026-12-14 09:00:00 -0600" value="4200" unit="count"/>
<Record type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="2026-12-14 08:00:00 -0600" endDate="2026-12-14 09:00:00 -0600" value="2500" unit="m"/>
<Record type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-12-14 08:00:00 -0600" endDate="2026-12-14 09:00:00 -0600" value="418.4" unit="kJ"/>
<Record type="HKQuantityTypeIdentifierHeartRate" startDate="2026-12-14 08:30:00 -0600" endDate="2026-12-14 08:30:00 -0600" value="142" unit="count/min"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" startDate="2026-12-14 06:00:00 -0600" endDate="2026-12-14 06:00:00 -0600" value="62" unit="count/min"/>
<Record type="HKQuantityTypeIdentifierBodyMass" startDate="2026-12-14 07:00:00 -0600" endDate="2026-12-14 07:00:00 -0600" value="220.462262" unit="lb"/>
<Record type="HKQuantityTypeIdentifierBodyFatPercentage" startDate="2026-12-14 07:00:00 -0600" endDate="2026-12-14 07:00:00 -0600" value="0.25" unit="%"/>
<Record type="HKQuantityTypeIdentifierHeight" startDate="2026-12-14 07:00:00 -0600" endDate="2026-12-14 07:00:00 -0600" value="1.7" unit="m"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" startDate="2026-12-13 23:00:00 -0600" endDate="2026-12-14 02:00:00 -0600" value="HKCategoryValueSleepAnalysisAsleepCore"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" startDate="2026-12-14 02:00:00 -0600" endDate="2026-12-14 02:30:00 -0600" value="HKCategoryValueSleepAnalysisAwake"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" startDate="2026-12-14 02:30:00 -0600" endDate="2026-12-14 06:00:00 -0600" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
<Workout workoutActivityType="HKWorkoutActivityTypeWalking" startDate="2026-12-14 08:00:00 -0600" endDate="2026-12-14 09:00:00 -0600" duration="60" totalEnergyBurned="300" totalEnergyBurnedUnit="kcal" totalDistance="2.5" totalDistanceUnit="km" sourceName="Mi Fitness"/>
</HealthData>`;
const rows=parseAppleHealthExport(xml);
assert.equal(rows.length,8,'daily activity summary + 5 body/cardio records + sleep + workout');
const byMetric=m=>rows.find(r=>r.data?.measure===m);
assert.equal(rows.find(r=>r.data?.activity==='Actividad diaria (Apple Salud)').data.steps,4200);
assert.equal(rows.find(r=>r.data?.activity==='Actividad diaria (Apple Salud)').data.distanceKm,2.5);
assert.equal(rows.find(r=>r.data?.activity==='Actividad diaria (Apple Salud)').data.activeKcal,100);
assert.equal(rows.find(r=>r.kind==='cardiovascular'&&r.data.context==='Apple Salud').data.heartRate,142);
assert.equal(rows.find(r=>r.kind==='cardiovascular'&&r.data.context==='Al despertar').data.heartRate,62);
assert.equal(byMetric('Peso (kg)').data.value,'100');
assert.equal(byMetric('Grasa corporal (%)').data.value,'25');
assert.equal(byMetric('Estatura (cm)').data.value,'170');
const sleep=rows.find(r=>r.kind==='sueno'); assert.equal(sleep.data.hours,6.5); assert.equal(sleep.data.date,'2026-12-14');
const workout=rows.find(r=>r.data?.activity==='HKWorkoutActivityTypeWalking'); assert.equal(workout.data.duration,60); assert.equal(workout.data.distanceKm,2.5); assert.equal(workout.data.activeKcal,300);
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length,'IDs are unique');
assert.deepEqual(parseAppleHealthExport(xml).map(r=>r.id),rows.map(r=>r.id),'IDs are deterministic for duplicate prevention');
assert.throws(()=>parseAppleHealthExport('<html>not health data</html>'),/export.xml válido/);
console.log('PASS: Apple Health XML fixture validates steps, distance, energy, heart rate, resting heart rate, weight, body fat, height, sleep aggregation, workout units, stable IDs and invalid-file rejection.');
