"""Mock of the Roborock integration for the E2E tests of the roborock card.

Only invented data. Provides `vacuum.ruby` with SEND_COMMAND, the response action
`roborock.get_maps` and two control actions for the tests (`roborock_mock.set_state`,
`roborock_mock.reset`). Not part of the released card; used only by the local test instance.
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

    async def reset(call: ServiceCall) -> None:
        vacuum_entity().reset()

    hass.services.async_register(
        "roborock", "get_maps", get_maps, supports_response=SupportsResponse.ONLY
    )
    hass.services.async_register(DOMAIN, "set_state", set_state, schema=SET_STATE_SCHEMA)
    hass.services.async_register(DOMAIN, "reset", reset)

    hass.async_create_task(discovery.async_load_platform(hass, "vacuum", DOMAIN, {}, config))
    return True
