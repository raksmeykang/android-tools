from __future__ import annotations

from .adb import Adb
from .config import settings
from .fastboot import Fastboot

adb = Adb(settings)
fastboot = Fastboot(settings)
