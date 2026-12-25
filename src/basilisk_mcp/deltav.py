"""Delta-v budgets for impulsive maneuvers (pure math, standard library only, no Basilisk).

``budget`` turns a list of maneuver dicts into a per-burn table, adds a margin and applies the
rocket equation burn after burn. Burn vectors use the ``[prograde, radial, normal]`` convention of
the ``impulsive_maneuvers`` module and of ``basilisk_mcp.dash.apply_burn``.
"""

from __future__ import annotations

import math
from typing import Any

from .errors import ValidationError
from .maneuvers import hohmann
from .registry import BODY_MU_M3PS2, MAX_BURNS, STANDARD_GRAVITY_MPS2
from .spec import BODY_RADIUS_KM

#: Fields of every maneuver type (all required); ``type`` and an optional ``name`` come on top.
MANEUVER_FIELDS: dict[str, tuple[str, ...]] = {
    "hohmann": ("from_altitude_km", "to_altitude_km"),
    "bielliptic": ("from_altitude_km", "to_altitude_km", "via_altitude_km"),
    "plane_change": ("altitude_km", "plane_change_deg"),
    "combined": ("from_altitude_km", "to_altitude_km", "plane_change_deg"),
    "phasing": ("altitude_km", "phase_angle_deg", "revolutions"),
    "deorbit": ("altitude_km", "perigee_altitude_km"),
    "custom": ("dv_mps",),
}

ASSUMPTIONS = [
    "Impulsive burns: no finite-burn, gravity, steering or drag losses.",
    "Two-body motion around a spherical body; altitudes are above its equatorial radius.",
    "Start and target orbits are circular; plane changes are made at the line of nodes.",
    "Constant isp. The margin is a percentage of the delta-v subtotal and is flown last.",
]

_MAX_NUMBER = 1e12
_MAX_NAME = 80


def _number(value: Any, label: str, minimum: float | None = None, maximum: float = _MAX_NUMBER,
            exclusive: bool = False) -> float:
    """Return ``value`` as a float inside the limits, or raise a ValidationError naming ``label``."""
    try:
        number = float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else math.nan
    except OverflowError:
        number = math.inf
    low = -_MAX_NUMBER if minimum is None else minimum
    if not math.isfinite(number) or number > maximum or number < low or (exclusive and number == low):
        raise ValidationError(f"{label} must be a number {'>' if exclusive else '>='} {low:g} and <= {maximum:g}.")
    return number


def _burn(prograde: float, normal: float = 0.0, **extra: Any) -> dict[str, Any]:
    return {"dv_mps": math.hypot(prograde, normal), "dv_prn_mps": [prograde, 0.0, normal], **extra}


def _transfer_altitudes(m: dict[str, Any], label: str) -> tuple[float, float]:
    h1 = _number(m["from_altitude_km"], f"{label}.from_altitude_km", 0.0)
    h2 = _number(m["to_altitude_km"], f"{label}.to_altitude_km", 0.0)
    if h1 == h2:
        raise ValidationError(f"{label}: from_altitude_km and to_altitude_km are equal: there is nothing to transfer.",
                              "Use 'plane_change' to change only the orbit plane." if m["type"] == "combined" else None)
    return h1, h2


# Every planner returns (burns, duration_s, details, start altitude [km], end altitude [km]).


def _hohmann(m, label, body, mu, radius_m):
    h1, h2 = _transfer_altitudes(m, label)
    plan = hohmann(body, h1, h2, 1.0, 1.0)
    return ([_burn(plan["burn_1_dv_mps"]), _burn(plan["burn_2_dv_mps"])], plan["transfer_time_s"],
            {"transfer_orbit": plan["transfer_orbit"]}, h1, h2)


def _bielliptic(m, label, body, mu, radius_m):
    h1, h2 = _transfer_altitudes(m, label)
    h_via = _number(m["via_altitude_km"], f"{label}.via_altitude_km", 0.0)
    if h_via < max(h1, h2):
        raise ValidationError(f"{label}.via_altitude_km must not be below from_altitude_km or to_altitude_km.",
                              "It is the far apoapsis shared by the two transfer ellipses.")
    r1, r2, rb = (radius_m + h * 1000.0 for h in (h1, h2, h_via))
    a1, a2 = 0.5 * (r1 + rb), 0.5 * (r2 + rb)

    def speed(r, a):
        return math.sqrt(mu * (2.0 / r - 1.0 / a))

    burns = [_burn(speed(r1, a1) - math.sqrt(mu / r1)), _burn(speed(rb, a2) - speed(rb, a1)),
             _burn(math.sqrt(mu / r2) - speed(r2, a2))]
    duration = math.pi * (math.sqrt(a1 ** 3 / mu) + math.sqrt(a2 ** 3 / mu))
    return burns, duration, {"hohmann_dv_mps": hohmann(body, h1, h2, 1.0, 1.0)["total_dv_mps"]}, h1, h2


def _plane_change(m, label, body, mu, radius_m):
    h = _number(m["altitude_km"], f"{label}.altitude_km", 0.0)
    angle = math.radians(_number(m["plane_change_deg"], f"{label}.plane_change_deg", 0.0, 180.0, exclusive=True))
    v = math.sqrt(mu / (radius_m + h * 1000.0))
    return [_burn(-2.0 * v * math.sin(0.5 * angle) ** 2, v * math.sin(angle))], 0.0, {}, h, h


def _optimal_split(cost, total: float) -> float:
    """Minimum of ``cost`` on [0, total]: a grid finds the valley, golden-section search refines it."""
    steps = 360
    best = min(range(steps + 1), key=lambda k: cost(total * k / steps))
    low, high = total * max(0, best - 1) / steps, total * min(steps, best + 1) / steps
    ratio = 0.5 * (math.sqrt(5.0) - 1.0)
    for _ in range(80):
        c, d = high - ratio * (high - low), low + ratio * (high - low)
        if cost(c) <= cost(d):
            high = d
        else:
            low = c
    return min((0.5 * (low + high), 0.0, total), key=cost)


def _combined(m, label, body, mu, radius_m):
    h1, h2 = _transfer_altitudes(m, label)
    angle = math.radians(_number(m["plane_change_deg"], f"{label}.plane_change_deg", 0.0, 180.0))
    plan = hohmann(body, h1, h2, 1.0, 1.0)
    v1, v2 = (math.sqrt(mu / (radius_m + h * 1000.0)) for h in (h1, h2))
    w1, w2 = v1 + plan["burn_1_dv_mps"], v2 - plan["burn_2_dv_mps"]  # transfer-orbit speeds at the two apsides

    def turn(before, after, theta):
        # The haversine form keeps full precision when theta is small.
        return math.hypot(after - before, 2.0 * math.sqrt(before * after) * math.sin(0.5 * theta))

    first = _optimal_split(lambda s: turn(v1, w1, s) + turn(w2, v2, angle - s), angle)
    second = angle - first
    # The burns sit on opposite nodes, so the same sense of rotation needs opposite normal components.
    burns = [_burn(w1 * math.cos(first) - v1, w1 * math.sin(first), plane_change_deg=math.degrees(first)),
             _burn(v2 * math.cos(second) - w2, -v2 * math.sin(second), plane_change_deg=math.degrees(second))]
    details = {
        "transfer_orbit": plan["transfer_orbit"],
        "plane_change_split_deg": [math.degrees(first), math.degrees(second)],
        "dv_if_all_at_burn_1_mps": turn(v1, w1, angle) + abs(v2 - w2),
        "dv_if_all_at_burn_2_mps": abs(w1 - v1) + turn(w2, v2, angle),
    }
    return burns, plan["transfer_time_s"], details, h1, h2


def _phasing(m, label, body, mu, radius_m):
    h = _number(m["altitude_km"], f"{label}.altitude_km", 0.0)
    phase = _number(m["phase_angle_deg"], f"{label}.phase_angle_deg", -360.0, 360.0)
    if phase == 0.0 or abs(phase) == 360.0:
        raise ValidationError(f"{label}.phase_angle_deg must be between -360 and 360 and not 0.",
                              "Positive: the target is ahead. Negative: the target is behind.")
    revolutions = _number(m["revolutions"], f"{label}.revolutions", 1.0, 10000.0)
    if revolutions != int(revolutions):
        raise ValidationError(f"{label}.revolutions must be a whole number of phasing orbits.")
    r = radius_m + h * 1000.0
    period = 2.0 * math.pi * math.sqrt(r ** 3 / mu)
    phasing_period = period * (1.0 - phase / (360.0 * revolutions))
    a = r * (phasing_period / period) ** (2.0 / 3.0)
    other = 2.0 * a - r
    perigee_km = (min(r, other) - radius_m) / 1000.0
    if perigee_km < 0.0:
        raise ValidationError(f"{label}: the phasing orbit has its perigee {-perigee_km:.1f} km below the surface.",
                              "Use more revolutions, or a negative phase angle (phase_angle_deg - 360) to wait in a "
                              "higher orbit.")
    dv = math.sqrt(mu * (2.0 / r - 1.0 / a)) - math.sqrt(mu / r)
    details = {"phasing_period_s": phasing_period, "perigee_altitude_km": perigee_km,
               "apogee_altitude_km": (max(r, other) - radius_m) / 1000.0}
    return [_burn(dv), _burn(-dv)], revolutions * phasing_period, details, h, h


def _deorbit(m, label, body, mu, radius_m):
    h = _number(m["altitude_km"], f"{label}.altitude_km", 0.0, exclusive=True)
    hp = _number(m["perigee_altitude_km"], f"{label}.perigee_altitude_km", -radius_m / 1000.0, exclusive=True)
    if hp >= h:
        raise ValidationError(f"{label}.perigee_altitude_km must be below altitude_km.")
    r, rp = radius_m + h * 1000.0, radius_m + hp * 1000.0
    a = 0.5 * (r + rp)
    dv = math.sqrt(mu / r) * (math.sqrt(2.0 * rp / (r + rp)) - 1.0)
    # A perigee below the surface is reached only on paper: no coast time then.
    duration = math.pi * math.sqrt(a ** 3 / mu) if hp >= 0.0 else None
    return [_burn(dv)], duration, {"perigee_altitude_km": hp}, h, None


def _custom(m, label, body, mu, radius_m):
    dv = _number(m["dv_mps"], f"{label}.dv_mps", 0.0, exclusive=True)
    return [{"dv_mps": dv, "dv_prn_mps": None}], None, {}, None, None


_PLANNERS = {"hohmann": _hohmann, "bielliptic": _bielliptic, "plane_change": _plane_change, "combined": _combined,
             "phasing": _phasing, "deorbit": _deorbit, "custom": _custom}


def _check_maneuver(m: Any, label: str) -> str:
    """Check type, name and field names; return the display name."""
    if not isinstance(m, dict):
        raise ValidationError(f"{label} must be an object with a 'type'.", f"Types: {', '.join(MANEUVER_FIELDS)}.")
    kind = m.get("type")
    if not isinstance(kind, str) or kind not in MANEUVER_FIELDS:
        raise ValidationError(f"{label} has unknown type {kind!r}.", f"Choose from {', '.join(MANEUVER_FIELDS)}.")
    fields = MANEUVER_FIELDS[kind]
    missing = [f for f in fields if m.get(f) is None]
    unknown = sorted(str(k) for k in m if k not in fields and k not in ("type", "name"))
    if missing or unknown:
        what = [f"needs {', '.join(missing)}"] if missing else []
        what += [f"does not take {', '.join(unknown)}"] if unknown else []
        raise ValidationError(f"{label} ({kind}) {' and '.join(what)}.",
                              f"Fields of '{kind}': {', '.join(fields)}, name (optional).")
    name = m.get("name") or kind.replace("_", " ")
    if not isinstance(name, str) or len(name) > _MAX_NAME:
        raise ValidationError(f"{label}.name must be text of at most {_MAX_NAME} characters.")
    return name


def budget(central_body: str, maneuvers: list[dict[str, Any]], margin_percent: float = 0.0,
           isp_s: float | None = None, initial_mass_kg: float | None = None, dry_mass_kg: float | None = None,
           available_propellant_kg: float | None = None) -> dict[str, Any]:
    """Delta-v and propellant budget of a maneuver sequence.

    Give ``initial_mass_kg`` (mass before the first burn) or ``dry_mass_kg`` (mass without propellant).
    With ``dry_mass_kg`` the initial mass is dry mass plus ``available_propellant_kg`` or, when that is
    unknown, the initial mass that needs exactly the budgeted propellant. Quantities that cannot be
    computed from the given inputs are None.
    """
    if not isinstance(central_body, str) or central_body not in BODY_MU_M3PS2:
        raise ValidationError(f"Unknown central body {central_body!r}.", f"Choose from {sorted(BODY_MU_M3PS2)}.")
    if not isinstance(maneuvers, list) or not maneuvers:
        raise ValidationError("maneuvers must be a non-empty list.",
                              'Example: [{"type": "hohmann", "from_altitude_km": 400, "to_altitude_km": 800}]')
    if len(maneuvers) > MAX_BURNS:
        raise ValidationError(f"At most {MAX_BURNS} maneuvers are allowed in one budget.")
    margin_percent = _number(margin_percent, "margin_percent", 0.0, 1000.0)
    if isp_s is not None:
        isp_s = _number(isp_s, "isp_s", 0.0, 1e6, exclusive=True)
    if initial_mass_kg is not None and dry_mass_kg is not None:
        raise ValidationError("Give initial_mass_kg or dry_mass_kg, not both.",
                              "To state the propellant load, add available_propellant_kg to either of them.")
    if initial_mass_kg is not None:
        initial_mass_kg = _number(initial_mass_kg, "initial_mass_kg", 0.0, exclusive=True)
    if dry_mass_kg is not None:
        dry_mass_kg = _number(dry_mass_kg, "dry_mass_kg", 0.0, exclusive=True)
    has_mass = initial_mass_kg is not None or dry_mass_kg is not None
    if available_propellant_kg is not None:
        available_propellant_kg = _number(available_propellant_kg, "available_propellant_kg", 0.0)
        if isp_s is None or not has_mass:
            raise ValidationError("available_propellant_kg needs isp_s and initial_mass_kg or dry_mass_kg.")
        if initial_mass_kg is not None and available_propellant_kg >= initial_mass_kg:
            raise ValidationError("available_propellant_kg must be smaller than initial_mass_kg.",
                                  "initial_mass_kg includes the propellant.")

    mu, radius_km = BODY_MU_M3PS2[central_body], BODY_RADIUS_KM[central_body]
    rows: list[dict[str, Any]] = []
    burns: list[dict[str, Any]] = []
    warnings: list[str] = []
    altitude: float | None = None
    for number, m in enumerate(maneuvers, start=1):
        label = f"maneuvers[{number - 1}]"
        name = _check_maneuver(m, label)
        planned, duration, details, start, end = _PLANNERS[m["type"]](m, label, central_body, mu, radius_km * 1000.0)
        if altitude is not None and start is not None and abs(start - altitude) > 1e-6:
            warnings.append(f"Maneuver {number} ({name}) starts at {start:g} km but the previous orbit is at "
                            f"{altitude:g} km.")
        if m["type"] != "custom":
            altitude = end
        if m["type"] == "phasing" and central_body == "earth" and details["perigee_altitude_km"] < 120.0:
            warnings.append(f"Maneuver {number} ({name}): the phasing perigee of "
                            f"{details['perigee_altitude_km']:.1f} km is inside the atmosphere.")
        rows.append({"maneuver": number, "name": name, "type": m["type"], "burn_count": len(planned),
                     "dv_mps": math.fsum(b["dv_mps"] for b in planned), "duration_s": duration, "details": details})
        burns += [{"maneuver": number, "name": name, "burn": k, **b} for k, b in enumerate(planned, start=1)]

    subtotal = math.fsum(b["dv_mps"] for b in burns)
    margin = subtotal * margin_percent / 100.0
    total = subtotal + margin
    out: dict[str, Any] = {
        "central_body": central_body, "maneuvers": rows, "burns": burns,
        "subtotal_dv_mps": subtotal, "margin_percent": margin_percent, "margin_dv_mps": margin,
        "total_dv_mps": total, "isp_s": isp_s,
        **dict.fromkeys(("propellant_fraction", "initial_mass_kg", "propellant_kg", "margin_propellant_kg",
                         "final_mass_kg", "available_propellant_kg", "remaining_propellant_kg", "available_dv_mps",
                         "remaining_dv_mps", "feasible")),
        "warnings": warnings, "assumptions": ASSUMPTIONS,
        "constants": {"mu_m3ps2": mu, "radius_km": radius_km, "g0_mps2": STANDARD_GRAVITY_MPS2},
    }
    if initial_mass_kg is not None:
        out["initial_mass_kg"] = initial_mass_kg
    if isp_s is None:
        if has_mass:
            warnings.append("Give isp_s to get propellant masses.")
        return out

    exhaust = STANDARD_GRAVITY_MPS2 * isp_s
    if total / exhaust > 100.0:
        raise ValidationError(f"{total:.6g} m/s is out of reach with isp_s={isp_s:g}: the mass ratio exceeds e^100.",
                              "Check isp_s [s] and the maneuver values.")
    out["propellant_fraction"] = -math.expm1(-total / exhaust)
    if not has_mass:
        warnings.append("Give initial_mass_kg or dry_mass_kg to get propellant masses.")
        return out
    if initial_mass_kg is None:
        # With too little propellant on board, the masses are those of the load the budget needs.
        required = dry_mass_kg * math.expm1(total / exhaust)
        short = available_propellant_kg is not None and required > available_propellant_kg * (1.0 + 1e-9)
        initial_mass_kg = dry_mass_kg + (required if available_propellant_kg is None or short
                                         else available_propellant_kg)
        if short:
            warnings.append("Not enough propellant: the masses shown are for the load this budget needs.")

    mass = initial_mass_kg
    for burn in burns:
        used = -mass * math.expm1(-burn["dv_mps"] / exhaust)
        burn.update(mass_before_kg=mass, propellant_kg=used, mass_after_kg=mass - used)
        mass -= used
    for row in rows:
        own = [b for b in burns if b["maneuver"] == row["maneuver"]]
        row.update(mass_before_kg=own[0]["mass_before_kg"], propellant_kg=math.fsum(b["propellant_kg"] for b in own),
                   mass_after_kg=own[-1]["mass_after_kg"])
    needed = -initial_mass_kg * math.expm1(-total / exhaust)
    out.update(initial_mass_kg=initial_mass_kg, propellant_kg=needed, final_mass_kg=initial_mass_kg - needed,
               margin_propellant_kg=-mass * math.expm1(-margin / exhaust))
    if available_propellant_kg is not None:
        # capacity = exhaust * ln(mass with the propellant on board / mass without it)
        capacity = (exhaust * math.log1p(available_propellant_kg / dry_mass_kg) if dry_mass_kg is not None
                    else -exhaust * math.log1p(-available_propellant_kg / initial_mass_kg))
        out.update(available_propellant_kg=available_propellant_kg,
                   remaining_propellant_kg=available_propellant_kg - needed, available_dv_mps=capacity,
                   remaining_dv_mps=capacity - total,
                   feasible=needed <= available_propellant_kg + 1e-9 * initial_mass_kg)
    return out
