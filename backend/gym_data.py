"""V-Fit Gym price list, copied from the gym's printed boards and flyer (confirmed by owner)."""

TREADMILL_ADDON = 50

PLANS = [
    {"id": "regular-session", "name": "Regular Session", "price": 99, "unit": "/ session", "duration_days": 1,
     "treadmill_addon": False, "tag": None, "notes": []},
    {"id": "monthly", "name": "Monthly", "price": 899, "unit": "/ month", "duration_days": 30,
     "treadmill_addon": True, "tag": None, "notes": ["(+50 Treadmill)"]},
    {"id": "student-senior", "name": "Student/Senior Rates", "price": 799, "unit": "/ month", "duration_days": 30,
     "treadmill_addon": True, "tag": None, "notes": ["(+50 Treadmill)", "No Valid ID No Discount"]},
    {"id": "2-months", "name": "2 Months", "price": 1800, "unit": "", "duration_days": 60,
     "treadmill_addon": True, "tag": "Hot Deals", "notes": ["(+50 Treadmill)"]},
    {"id": "3-months", "name": "3 Months", "price": 2500, "unit": "", "duration_days": 90,
     "treadmill_addon": True, "tag": None, "notes": ["(+50 Treadmill)"]},
    {"id": "6-months", "name": "6 Months Membership", "price": 4800, "unit": "", "duration_days": 180,
     "treadmill_addon": False, "tag": None, "notes": ["FREE WiFi", "FREE Treadmill"]},
    {"id": "1-year", "name": "1 Year Membership", "price": 9500, "unit": "", "duration_days": 365,
     "treadmill_addon": False, "tag": None, "notes": ["FREE WiFi", "FREE Treadmill"]},
]

PLAN_MAP = {p["id"]: p for p in PLANS}

COACHING_30 = {
    "id": "30-days-coaching", "name": "30 Days Coaching", "price": 2000,
    "features": ["1 Month meal plan", "30 Days weight training program", "Build muscle, lose fat",
                 "Increase Strength", "Valid for 1 Month"],
}
