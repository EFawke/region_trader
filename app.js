const express = require('express');
const axios = require('axios');

const port = 4000;
const app = express();
app.listen(port);

// console.log(app);

const getGoodItems = async () => {
    const market = await axios.get('https://esi.evetech.net/markets/groups');
    console.log(market.data);
}

getGoodItems();