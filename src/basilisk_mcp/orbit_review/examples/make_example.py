"""Rebuild a tiny, synthetic NPZ example for the local reader. No real mission data."""

import json
from pathlib import Path

import numpy as np

base = Path(__file__).resolve().parent / "sample"
base.mkdir(exist_ok=True)
mu = 398600.436e9
radius = 6378136.6
r = radius + 450000
t = np.arange(0.0, 5401.0, 10.0)
u = t * np.sqrt(mu / r**3)
inc = np.deg2rad(51.6)


def orbital(x, y):
    return np.stack([x, y * np.cos(inc), y * np.sin(inc)], axis=1)


pos = r * orbital(np.cos(u), np.sin(u))
vel = np.sqrt(mu / r) * orbital(-np.sin(u), np.cos(u))
sigma = np.zeros_like(pos)
err = np.zeros_like(pos)
err[:, 0] = np.tan(np.deg2rad(0.3 + 4 * np.exp(-(((t - 900) / 60) ** 2))) / 4)
np.savez_compressed(
    base / "results.npz",
    state__time_s=t,
    state__r_BN_N=pos,
    state__v_BN_N=vel,
    state__sigma_BN=sigma,
    error__time_s=t,
    error__sigma_BR=err,
    rw__time_s=t,
    rw__wheelSpeeds=orbital(40 * np.sin(u), 60 * np.cos(u)),
)
summary = {
    "source": "Generated circular test, not a flight",
    "gravity": {"primary": {"central_body": "earth", "mu_m3ps2": mu, "radius_m": radius}},
    "recorders": {"state": {"source": "DEMO-450.scStateOutMsg"}},
}
(base / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf8")
(base / "spec.json").write_text(
    json.dumps(
        {
            "example": True,
            "altitude_km": 450,
            "inclination_deg": 51.6,
            "peak_deg": 4.3,
            "peak_s": 900,
            "reference": "Synthetic attitude error, body axes fixed in ECI",
        },
        indent=2,
    ),
    encoding="utf8",
)
