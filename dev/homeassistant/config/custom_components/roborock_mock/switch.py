"""Mock dock switches of the E2E tests (mop drying, mop washing, dust emptying, child lock)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.typing import ConfigType, DiscoveryInfoType

from . import DOMAIN


async def async_setup_platform(
    hass: HomeAssistant,
    config: ConfigType,
    async_add_entities: AddEntitiesCallback,
    discovery_info: DiscoveryInfoType | None = None,
) -> None:
    """Adds the four mock dock switches (no device, default `off`)."""
    entities = [
        MockSwitch("Ruby Dock Mopp-Trocknung", "switch.ruby_dock_mopp_trocknung", "roborock_mock_ruby_dock_mop_drying"),
        MockSwitch("Ruby Dock Moppwäsche", "switch.ruby_dock_moppwasche", "roborock_mock_ruby_dock_mop_wash"),
        MockSwitch("Ruby Dock Staubentleerung", "switch.ruby_dock_staubentleerung", "roborock_mock_ruby_dock_dust_empty"),
        MockSwitch("Ruby Dock Kindersicherung", "switch.ruby_dock_kindersicherung", "roborock_mock_ruby_dock_child_lock"),
    ]
    hass.data[DOMAIN]["switches"] = {entity.entity_id: entity for entity in entities}
    async_add_entities(entities)


class MockSwitch(SwitchEntity):
    """Switch without a device: turn_on/turn_off/toggle are counted (and can be made to fail)."""

    _attr_should_poll = False

    def __init__(self, name: str, entity_id: str, unique_id: str) -> None:
        self._attr_name = name
        self.entity_id = entity_id
        self._attr_unique_id = unique_id
        self._attr_is_on = False
        self._attr_available = True
        self._calls: list[str] = []

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Counter and values of the recorded switch calls for the assertions."""
        return {
            "switch_calls": len(self._calls),
            "last_call": self._calls[-1] if self._calls else None,
            "calls": self._calls,
        }

    def set_value(self, value: str) -> None:
        """Test control: sets `on`/`off` without counting a call."""
        self._attr_is_on = value == "on"
        self.async_write_ha_state()

    def set_available(self, available: bool) -> None:
        self._attr_available = available
        self.async_write_ha_state()

    def reset(self) -> None:
        self._calls = []
        self._attr_available = True
        self._attr_is_on = False
        self.async_write_ha_state()

    async def _record(self, call: str, is_on: bool) -> None:
        self._calls.append(call)
        if self.hass.data[DOMAIN].get("fail_calls"):
            self.async_write_ha_state()
            raise HomeAssistantError("Mock failure: switch call rejected")
        self._attr_is_on = is_on
        self.async_write_ha_state()

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._record("turn_on", True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._record("turn_off", False)

    async def async_toggle(self, **kwargs: Any) -> None:
        await self._record("toggle", not self._attr_is_on)
