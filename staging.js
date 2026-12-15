// Local integration environment only. Separate database from both legacy launchers.
process.env.INKORA_V2='1'
process.env.PORT=process.env.PORT||'4182'
process.env.INKORA_DATA='./v2-data'
process.env.INKORA_STORAGE='local'
require('./server')
