"""Mock selects of the E2E tests: mop intensity and raw cleaning mode of `vacuum.ruby`."""

from __future__ import annotations

from typing import Any

from homeassistant.components.select import SelectEntity
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.typing import ConfigType, DiscoveryInfoType

from . import DOMAIN

# Option lists of the reference device (raw values, as the integration reports them).
MOP_INTENSITY_OPTIONS = ["off", "mild", "standard", "intense", "extreme", "smart_mode", "custom"]
CLEANING_MODE_OPTIONS = ["vacuum", "vac_and_mop", "mop", "custom", "smart_mode"]


async def async_setup_platform(
    hass: HomeAssistant,
    config: ConfigType,
    async_add_entities: AddEntitiesCallback,
    discovery_info: DiscoveryInfoType | None = None,
) -> None:
    """Adds the two mock selects."""
    entities = [
        MockSelect(
            "Ruby Wisch-Intensität",
            "select.ruby_wisch_intensitat",
            "roborock_mock_ruby_mop_intensity",
            MOP_INTENSITY_OPTIONS,
            "standard",
        ),
        MockSelect(
            "Ruby Reinigungsmodus",
            "select.ruby_reinigungsmodus",
            "roborock_mock_ruby_cleaning_mode",
            CLEANING_MODE_OPTIONS,
            "vacuum",
        ),
    ]
    hass.data[DOMAIN]["selects"] = {entity.entity_id: entity for entity in entities}
    async_add_entities(entities)


class MockSelect(SelectEntity):
    """Select without a device: `select_option` is counted (and can be made to fail by the tests)."""

    _attr_should_poll = False

    def __init__(
        self, name: str, entity_id: str, unique_id: str, options: list[str], initial: str
    ) -> None:
        self._attr_name = name
        self.entity_id = entity_id
        self._attr_unique_id = unique_id
        self._attr_options = options
        self._initial = initial
        self._attr_current_option = initial
        self._attr_available = True
        self._calls: list[str] = []

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Counter and values of the recorded `select.select_option` calls for the assertions."""
        return {
            "select_option_calls": len(self._calls),
            "last_option": self._calls[-1] if self._calls else None,
            "options_called": self._calls,
        }

    def set_option(self, option: str) -> None:
        """Test control: sets the value without counting a call."""
        self._attr_current_option = option
        self.async_write_ha_state()

    def set_available(self, available: bool) -> None:
        self._attr_available = available
        self.async_write_ha_state()

    def reset(self) -> None:
        self._calls = []
        self._attr_available = True
        self._attr_current_option = self._initial
        self.async_write_ha_state()

    async def async_select_option(self, option: str) -> None:
        self._calls.append(option)
        if self.hass.data[DOMAIN].get("fail_calls"):
            self.async_write_ha_state()
            raise HomeAssistantError("Mock failure: select_option rejected")
        self._attr_current_option = option
        self.async_write_ha_state()
