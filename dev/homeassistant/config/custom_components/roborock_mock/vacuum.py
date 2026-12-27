"""Mock vacuum `vacuum.ruby` of the E2E tests: state is set by the tests, commands are recorded."""

from __future__ import annotations

from typing import Any

from homeassistant.components.vacuum import (
    StateVacuumEntity,
    VacuumActivity,
    VacuumEntityFeature,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.typing import ConfigType, DiscoveryInfoType

from . import DOMAIN

# Select of the cleaning mode (configuration.yaml); its state at the time of the command shows
# that the card set the default mode before it started.
MODE_SELECT = "select.robert_reinigungsmodus"

# Fan speeds of the reference device; `balanced` is the default after `roborock_mock.reset`.
FAN_SPEED_LIST = ["quiet", "balanced", "turbo", "max", "max_plus", "off", "smart_mode", "custom"]
DEFAULT_FAN_SPEED = "balanced"


async def async_setup_platform(
    hass: HomeAssistant,
    config: ConfigType,
    async_add_entities: AddEntitiesCallback,
    discovery_info: DiscoveryInfoType | None = None,
) -> None:
    """Adds the one mock vacuum."""
    entity = MockVacuum()
    hass.data[DOMAIN]["vacuum"] = entity
    async_add_entities([entity])


class MockVacuum(StateVacuumEntity):
    """Vacuum without a device: the activity follows the actions and the test control."""

    _attr_name = "Ruby"
    _attr_unique_id = "roborock_mock_ruby"
    _attr_should_poll = False
    _attr_supported_features = (
        VacuumEntityFeature.START
        | VacuumEntityFeature.PAUSE
        | VacuumEntityFeature.STOP
        | VacuumEntityFeature.RETURN_HOME
        | VacuumEntityFeature.SEND_COMMAND
        | VacuumEntityFeature.FAN_SPEED
    )
    _attr_fan_speed_list = FAN_SPEED_LIST

    def __init__(self) -> None:
        self._attr_activity = VacuumActivity.DOCKED
        self._attr_fan_speed = DEFAULT_FAN_SPEED
        self._attr_available = True
        self._commands: list[dict[str, Any]] = []
        self._fan_speed_calls: list[str] = []

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Recorded calls, newest last, for the assertions of the tests."""
        return {
            "commands": self._commands,
            "last_command": self._commands[-1] if self._commands else None,
            "fan_speed_calls": len(self._fan_speed_calls),
            "last_fan_speed_call": self._fan_speed_calls[-1] if self._fan_speed_calls else None,
            "fan_speeds_called": self._fan_speed_calls,
        }

    def set_activity(self, activity: VacuumActivity) -> None:
        self._attr_activity = activity
        self.async_write_ha_state()

    def set_fan_speed_value(self, fan_speed: str) -> None:
        """Test control: sets the fan speed without counting a call."""
        self._attr_fan_speed = fan_speed
        self.async_write_ha_state()

    def set_available(self, available: bool) -> None:
        self._attr_available = available
        self.async_write_ha_state()

    def reset(self) -> None:
        self._commands = []
        self._fan_speed_calls = []
        self._attr_fan_speed = DEFAULT_FAN_SPEED
        self._attr_available = True
        self.set_activity(VacuumActivity.DOCKED)

    async def async_set_fan_speed(self, fan_speed: str, **kwargs: Any) -> None:
        self._fan_speed_calls.append(fan_speed)
        if self.hass.data[DOMAIN].get("fail_calls"):
            self.async_write_ha_state()
            raise HomeAssistantError("Mock failure: set_fan_speed rejected")
        self._attr_fan_speed = fan_speed
        self.async_write_ha_state()

    async def async_start(self) -> None:
        self.set_activity(VacuumActivity.CLEANING)

    async def async_pause(self) -> None:
        self.set_activity(VacuumActivity.PAUSED)

    async def async_stop(self, **kwargs: Any) -> None:
        self.set_activity(VacuumActivity.IDLE)

    async def async_return_to_base(self, **kwargs: Any) -> None:
        self.set_activity(VacuumActivity.RETURNING)

    async def async_send_command(
        self, command: str, params: dict[str, Any] | list[Any] | None = None, **kwargs: Any
    ) -> None:
        mode = self.hass.states.get(MODE_SELECT)
        self._commands.append(
            {"command": command, "params": params, "mode": mode.state if mode else None}
        )
        if command == "app_segment_clean":
            self._attr_activity = VacuumActivity.CLEANING
        self.async_write_ha_state()
