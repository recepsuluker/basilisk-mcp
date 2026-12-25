"""Hohmann transfer: raise a low Earth orbit with two burns that change the simulated velocity.

Press Run, then open the "Executed" tab of the Delta-V panel. Burn 2 is computed from the state the
simulation has reached, so the delta-v and altitude printed at the end are a real check of the theory.
"""
import math

import numpy as np
from Basilisk.simulation import spacecraft
from Basilisk.utilities import SimulationBaseClass, macros, orbitalMotion, simIncludeGravBody

from basilisk_mcp.dash import apply_burn, environment, param, run, watch

environment("2026-12-25T02:00:00Z")  # UTC at simulation time 0: ground track and eclipses in Orbit Review

start_km = param("start_altitude_km", 400.0, min=200, max=36000, description="circular start orbit [km]")
target_km = param("target_altitude_km", 800.0, min=200, max=36000, description="circular target orbit [km]")
isp_s = param("isp_s", 220.0, min=1, max=10000, description="specific impulse [s]")
mass_kg = param("mass_kg", 500.0, min=1, description="mass before the first burn [kg]")
dt_s = 5.0  # integration step [s]; the burns happen on multiples of it
G0 = 9.80665  # standard gravity in the rocket equation [m/s^2]

sim = SimulationBaseClass.SimBaseClass()
process = sim.CreateNewProcess("dynamics")
process.addTask(sim.CreateNewTask("dynTask", macros.sec2nano(dt_s)))

sc = spacecraft.Spacecraft()
sc.ModelTag = "spacecraft"
sc.hub.mHub = mass_kg
sim.AddModelToTask("dynTask", sc)

gravity = simIncludeGravBody.gravBodyFactory()
earth = gravity.createEarth()
earth.isCentralBody = True
gravity.addBodiesTo(sc)
mu, radius_m = earth.mu, earth.radEquator

r1 = radius_m + start_km * 1000.0
r2 = radius_m + target_km * 1000.0
elements = orbitalMotion.ClassicElements()
elements.a = r1
elements.e = 0.0
elements.i = 28.5 * macros.D2R
elements.Omega = elements.omega = elements.f = 0.0
sc.hub.r_CN_NInit, sc.hub.v_CN_NInit = orbitalMotion.elem2rv(mu, elements)

recorder = watch(sim, "dynTask", sc.scStateOutMsg, ["r_BN_N", "v_BN_N"], label="spacecraft")


def on_grid(time_s):
    """Nearest multiple of the integration step."""
    return round(time_s / dt_s) * dt_s


# Theory: two tangential impulses, half a revolution of the transfer ellipse apart.
dv1 = math.sqrt(mu / r1) * (math.sqrt(2.0 * r2 / (r1 + r2)) - 1.0)
dv2 = math.sqrt(mu / r2) * (1.0 - math.sqrt(2.0 * r1 / (r1 + r2)))
theory = abs(dv1) + abs(dv2)
t1 = on_grid(600.0)
t2 = on_grid(t1 + math.pi * math.sqrt((0.5 * (r1 + r2)) ** 3 / mu))
end = on_grid(t2 + 2.0 * math.pi * math.sqrt(r2 ** 3 / mu))

sim.InitializeSimulation()
if not run(sim, t1):
    raise SystemExit
used1 = apply_burn(sc, "Burn 1", t1, [dv1, 0.0, 0.0], isp_s=isp_s, mass_kg=mass_kg)

if not run(sim, t2, start_time_s=t1):
    raise SystemExit
# Circularize from the simulated state, not from the theoretical one.
r_now, v_now = np.linalg.norm(recorder.r_BN_N[-1]), np.linalg.norm(recorder.v_BN_N[-1])
mass_2 = mass_kg * math.exp(-used1 / (G0 * isp_s))
used2 = apply_burn(sc, "Burn 2", t2, [math.sqrt(mu / r_now) - v_now, 0.0, 0.0],
                   isp_s=isp_s, mass_kg=mass_2)

if not run(sim, end, start_time_s=t2):
    raise SystemExit
final = recorder.times() * macros.NANO2SEC > t2
altitude_km = (np.linalg.norm(recorder.r_BN_N[final], axis=1) - radius_m) / 1000.0
total = used1 + used2
print(f"achieved altitude {altitude_km.min():.3f} to {altitude_km.max():.3f} km, target {target_km:.3f} km")
print(f"total delta-v {total:.3f} m/s, Hohmann theory {theory:.3f} m/s")
print(f"propellant {mass_kg * (1.0 - math.exp(-total / (G0 * isp_s))):.2f} kg of {mass_kg:.1f} kg")
