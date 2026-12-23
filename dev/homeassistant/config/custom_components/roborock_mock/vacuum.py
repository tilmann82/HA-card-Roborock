"""Mock vacuum `vacuum.ruby` of the E2E tests: state is set by the tests, commands are recorded."""

from __future__ import annotations

from typing import Any

from homeassistant.components.vacuum import (
    StateVacuumEntity,
    VacuumActivity,
    VacuumEntityFeature,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.typing import ConfigType, DiscoveryInfoType

from . import DOMAIN

# Select of the cleaning mode (configuration.yaml); its state at the time of the command shows
# that the card set the default mode before it started.
MODE_SELECT = "select.robert_reinigungsmodus"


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
    )

    def __init__(self) -> None:
        self._attr_activity = VacuumActivity.DOCKED
        self._commands: list[dict[str, Any]] = []

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Recorded `send_command` calls, newest last, for the assertions of the tests."""
        return {"commands": self._commands, "last_command": self._commands[-1] if self._commands else None}

    def set_activity(self, activity: VacuumActivity) -> None:
        self._attr_activity = activity
        self.async_write_ha_state()

    def reset(self) -> None:
        self._commands = []
        self.set_activity(VacuumActivity.DOCKED)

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
