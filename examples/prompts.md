# Example prompts

Once the server is connected to your MCP client, these prompts exercise each
tool. The model chooses the tool and arguments; you just ask.

## Library of Congress (`loc_search`, no key needed)

- "Search the Library of Congress for 1870 maps of Chester County, South Carolina."
- "Find LOC newspaper pages mentioning the Freedmen's Bureau in 1868."
- "Look for Dorothea Lange photographs in the Library of Congress."

## DPLA (`dpla_search`, needs `DPLA_API_KEY`)

- "Find DPLA items about Freedmen's Bureau labor contracts."
- "Search DPLA for oral histories from Pittsburgh steelworkers."
- "What does DPLA have on the 1918 influenza pandemic in Pennsylvania?"

## CourtListener (`courtlistener_search`)

- "Search CourtListener for recent Third Circuit opinions mentioning qualified immunity."
- "Find the Supreme Court opinion in Brown v. Board of Education on CourtListener."
- "Look up RECAP dockets mentioning 'student loan' filed in the Western District of Pennsylvania."

## Census Bureau (`census_data`)

- "What's the total population of every state in the 2023 ACS 5-year data?"
  *(variables `NAME`, `B01003_001E`; geography `state:*`)*
- "Compare median household income (`B19013_001E`) across Pennsylvania counties."
  *(geography `county:*`, in `state:42`)*
- "How many people lived in Pittsburgh in the 2020 decennial census?"
  *(dataset `dec/pl`, variable `P1_001N`, geography `place:61000`, in `state:42`)*

## FRED (`fred_series`, needs `FRED_API_KEY`)

- "Pull monthly UNRATE from FRED since 2020 and describe the trend."
- "Get CPIAUCSL for the last five years — what's the total percent change?"
- "Fetch the 10-year Treasury rate (DGS10) for 2024 and find its peak."

## Combining tools

- "Find LOC photos of 1930s Pittsburgh, then pull FRED's unemployment series
  for the same decade and put the two side by side."
- "Search CourtListener for voting-rights opinions from 1965, and check the
  2023 ACS population of the states those cases came from."
