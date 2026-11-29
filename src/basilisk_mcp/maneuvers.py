"""Maneuver planning helpers (pure math, no Basilisk) and maneuver summaries.

The planner returns burns in the ``[prograde, radial, normal]`` convention of the
``impulsive_maneuvers`` module, ready to pass as its ``burn_times_s`` and
``burn_dv_prn_mps`` parameters.
"""

from __future__ import annotations

import math
from typing import Any

from .errors import ValidationError
from .registry import BODY_MU_M3PS2, STANDARD_GRAVITY_MPS2
from .spec import BODY_RADIUS_KM


def hohmann(central_body: str, from_altitude_km: float, to_altitude_km: float, start_time_s: float,
            dt_s: float = 10.0) -> dict[str, Any]:
    """Two-burn coplanar transfer between circular orbits.

    Burns are placed on the dynamics time grid (multiples of ``dt_s``); the rounding of the second burn
    time is reported in ``second_burn_time_rounding_s``.
    """
    if central_body not in BODY_MU_M3PS2:
        raise ValidationError(f"Unknown central body {central_body!r}.", f"Choose from {sorted(BODY_MU_M3PS2)}.")
    for label, value in (("from_altitude_km", from_altitude_km), ("to_altitude_km", to_altitude_km)):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
            raise ValidationError(f"{label} must be a finite number >= 0 (km above the equatorial radius).")
    for label, value in (("start_time_s", start_time_s), ("dt_s", dt_s)):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0:
            raise ValidationError(f"{label} must be a positive number.")
    if from_altitude_km == to_altitude_km:
        raise ValidationError("from_altitude_km and to_altitude_km are equal: there is nothing to transfer.")

    mu = BODY_MU_M3PS2[central_body]
    radius_m = BODY_RADIUS_KM[central_body] * 1000.0
    r1 = radius_m + from_altitude_km * 1000.0
    r2 = radius_m + to_altitude_km * 1000.0
    a_transfer = 0.5 * (r1 + r2)
    dv1 = math.sqrt(mu / r1) * (math.sqrt(2.0 * r2 / (r1 + r2)) - 1.0)
    dv2 = math.sqrt(mu / r2) * (1.0 - math.sqrt(2.0 * r1 / (r1 + r2)))
    transfer_s = math.pi * math.sqrt(a_transfer ** 3 / mu)

    first = round(start_time_s / dt_s) * dt_s
    if first <= 0:
        first = dt_s
    second = round((first + transfer_s) / dt_s) * dt_s
    return {
        "central_body": central_body,
        "from_radius_km": r1 / 1000.0,
        "to_radius_km": r2 / 1000.0,
        "burn_1_dv_mps": dv1,
        "burn_2_dv_mps": dv2,
        "total_dv_mps": abs(dv1) + abs(dv2),
        "transfer_time_s": transfer_s,
        "transfer_orbit": {"semi_major_axis_km": a_transfer / 1000.0,
                           "eccentricity": abs(r2 - r1) / (r1 + r2)},
        "burn_times_s": [first, second],
        "second_burn_time_rounding_s": second - (first + transfer_s),
        "impulsive_maneuvers_params": {
            "burn_times_s": [first, second],
            "burn_dv_prn_mps": [[dv1, 0.0, 0.0], [dv2, 0.0, 0.0]],
        },
        "note": ("Burn 1 at the start radius raises (or lowers) the far side of the orbit; burn 2 half a transfer "
                 "period later circularizes. Both burns must happen at the right orbit phase: start the spacecraft "
                 "on the circular orbit and burn at t = burn_times_s. Add them with add_module "
                 "'impulsive_maneuvers' and attach_to the spacecraft."),
    }


def maneuver_summary(summary: dict[str, Any], sc: str, params: dict[str, Any], mass_kg: float) -> dict[str, Any]:
    """Executed burns of one spacecraft, total delta-v, and an optional rocket-equation propellant estimate."""
    burns = [m for m in summary.get("maneuvers", []) if m["spacecraft"] == sc]
    total = sum(m["dv_mps"] for m in burns)
    out: dict[str, Any] = {"burns": burns, "burn_count": len(burns), "total_dv_mps": total}
    isp = params.get("isp_s")
    if isp is not None:
        fraction = 1.0 - math.exp(-total / (STANDARD_GRAVITY_MPS2 * isp))
        out["propellant_estimate"] = {
            "isp_s": isp,
            "initial_mass_kg": mass_kg,
            "propellant_kg": mass_kg * fraction,
            "note": "Tsiolkovsky rocket equation for the total delta-v. The simulation keeps the mass constant.",
        }
    return out
