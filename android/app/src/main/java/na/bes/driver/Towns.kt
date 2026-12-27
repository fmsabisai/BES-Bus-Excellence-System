package na.bes.driver

/** Names of the towns, the same as TOWNS in web/core. */
private val NAMES = mapOf(
    "windhoek" to "Windhoek", "okahandja" to "Okahandja", "otjiwarongo" to "Otjiwarongo", "otavi" to "Otavi",
    "tsumeb" to "Tsumeb", "omuthiya" to "Omuthiya", "ondangwa" to "Ondangwa", "ongwediva" to "Ongwediva",
    "oshakati" to "Oshakati", "outapi" to "Outapi", "ruacana" to "Ruacana", "oshikango" to "Oshikango",
    "eenhana" to "Eenhana", "grootfontein" to "Grootfontein", "rundu" to "Rundu", "divundu" to "Divundu",
    "kongola" to "Kongola", "katima" to "Katima Mulilo", "karibib" to "Karibib", "usakos" to "Usakos",
    "swakopmund" to "Swakopmund", "walvisbay" to "Walvis Bay", "rehoboth" to "Rehoboth", "mariental" to "Mariental",
    "keetmanshoop" to "Keetmanshoop", "luderitz" to "Lüderitz", "karasburg" to "Karasburg", "gobabis" to "Gobabis",
    "outjo" to "Outjo", "opuwo" to "Opuwo",
)

fun town(id: String?): String = NAMES[id] ?: id.orEmpty().replaceFirstChar { it.uppercase() }
