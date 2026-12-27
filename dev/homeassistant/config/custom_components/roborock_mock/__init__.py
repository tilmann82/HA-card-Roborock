"""Mock of the Roborock integration for the E2E tests of the roborock card.

Also provides four dock switches (`switch.ruby_dock_mopp_trocknung`, `..._moppwasche`,
`..._staubentleerung`, `..._kindersicherung`); `set_value` takes `on`/`off` for them.

Only invented data. Provides `vacuum.ruby` with SEND_COMMAND and FAN_SPEED, the selects
`select.ruby_wisch_intensitat` and `select.ruby_reinigungsmodus`, the response action
`roborock.get_maps` and control actions for the tests (`roborock_mock.set_state`, `reset`,
`set_value`, `set_available`, `set_failure`). Not part of the released card; used only by the local test instance.
"""

from __future__ import annotations

from homeassistant.components.vacuum import VacuumActivity
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv, discovery
from homeassistant.helpers.typing import ConfigType
import voluptuous as vol

DOMAIN = "roborock_mock"
VACUUM_ID = "vacuum.ruby"

# Same shape as the answer of the real `roborock.get_maps`: rooms as {segment id: name}.
MAPS = [
    {"flag": 0, "name": "Erdgeschoss", "rooms": {"16": "Küche", "17": "Wohnzimmer", "18": "Flur"}},
    {"flag": 1, "name": "Obergeschoss", "rooms": {"32": "Bad", "33": "Schlafzimmer"}},
]

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)

SET_STATE_SCHEMA = vol.Schema({vol.Required("state"): vol.In([a.value for a in VacuumActivity])})

MOCK_ENTITY_IDS = [
    VACUUM_ID,
    "select.ruby_wisch_intensitat",
    "select.ruby_reinigungsmodus",
    "switch.ruby_dock_mopp_trocknung",
    "switch.ruby_dock_moppwasche",
    "switch.ruby_dock_staubentleerung",
    "switch.ruby_dock_kindersicherung",
]
SET_VALUE_SCHEMA = vol.Schema(
    {vol.Required("entity_id"): vol.In(MOCK_ENTITY_IDS), vol.Required("value"): cv.string}
)
SET_AVAILABLE_SCHEMA = vol.Schema(
    {vol.Required("entity_id"): vol.In(MOCK_ENTITY_IDS), vol.Required("available"): cv.boolean}
)
SET_FAILURE_SCHEMA = vol.Schema({vol.Required("fail"): cv.boolean})


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Registers the actions and loads the vacuum platform."""
    hass.data[DOMAIN] = {}

    def vacuum_entity():
        entity = hass.data[DOMAIN].get("vacuum")
        if entity is None:
            raise ServiceValidationError("The mock vacuum is not loaded yet")
        return entity

    async def get_maps(call: ServiceCall) -> ServiceResponse:
        requested = call.data.get("entity_id") or VACUUM_ID
        ids = [requested] if isinstance(requested, str) else list(requested)
        return {entity_id: {"maps": MAPS} for entity_id in ids}

    async def set_state(call: ServiceCall) -> None:
        vacuum_entity().set_activity(VacuumActivity(call.data["state"]))

    def mock_entity(entity_id: str):
        if entity_id == VACUUM_ID:
            return vacuum_entity()
        entity = hass.data[DOMAIN].get("selects", {}).get(entity_id) or hass.data[DOMAIN].get(
            "switches", {}
        ).get(entity_id)
        if entity is None:
            raise ServiceValidationError(f"{entity_id} is not a mock entity (or not loaded yet)")
        return entity

    async def reset(call: ServiceCall) -> None:
        hass.data[DOMAIN]["fail_calls"] = False
        for select in hass.data[DOMAIN].get("selects", {}).values():
            select.reset()
        for switch in hass.data[DOMAIN].get("switches", {}).values():
            switch.reset()
        vacuum_entity().reset()

    async def set_value(call: ServiceCall) -> None:
        """Sets the fan speed (vacuum) or the option (select) without counting a call."""
        entity = mock_entity(call.data["entity_id"])
        if call.data["entity_id"] == VACUUM_ID:
            entity.set_fan_speed_value(call.data["value"])
        elif call.data["entity_id"].startswith("switch."):
            if call.data["value"] not in ("on", "off"):
                raise ServiceValidationError("Switch value must be 'on' or 'off'")
            entity.set_value(call.data["value"])
        else:
            entity.set_option(call.data["value"])

    async def set_available(call: ServiceCall) -> None:
        mock_entity(call.data["entity_id"]).set_available(call.data["available"])

    async def set_failure(call: ServiceCall) -> None:
        """While active, `set_fan_speed` and `select_option` and the dock switch calls are counted but raise an error."""
        hass.data[DOMAIN]["fail_calls"] = call.data["fail"]

    hass.services.async_register(
        "roborock", "get_maps", get_maps, supports_response=SupportsResponse.ONLY
    )
    hass.services.async_register(DOMAIN, "set_state", set_state, schema=SET_STATE_SCHEMA)
    hass.services.async_register(DOMAIN, "reset", reset)
    hass.services.async_register(DOMAIN, "set_value", set_value, schema=SET_VALUE_SCHEMA)
    hass.services.async_register(DOMAIN, "set_available", set_available, schema=SET_AVAILABLE_SCHEMA)
    hass.services.async_register(DOMAIN, "set_failure", set_failure, schema=SET_FAILURE_SCHEMA)

    hass.async_create_task(discovery.async_load_platform(hass, "vacuum", DOMAIN, {}, config))
    hass.async_create_task(discovery.async_load_platform(hass, "select", DOMAIN, {}, config))
    hass.async_create_task(discovery.async_load_platform(hass, "switch", DOMAIN, {}, config))
    return True
