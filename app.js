const express = require('express');
const axios = require('axios');
const cliProgress = require('cli-progress');
const fs = require('fs');
// const lightItems = require('./light_item_ids.json');

const port = 4000;
const app = express();
app.listen(port);

console.log("Greetings Capsuleer");

const plusTenPercent = (num) => {
    return num + ((num / 100) * 10);
}

const removeBulkiest = async (id) => {
    const res = await axios.get(`https://esi.evetech.net/latest/universe/types/${id}/`)
    const isLight = res.data.packaged_volume <= 5 ? true : false
    return {
        isLight: isLight,
        volume: res.data.packaged_volume,
        name: res.data.name
    };
}

const parsePrices = async (id) => {
    const returnObject = {};
    //jita
    const jitaData = await axios.get(`https://esi.evetech.net/latest/markets/10000002/orders/?type_id=${id}`)
    const buyordermax = jitaData.data.filter((data) => data.is_buy_order).sort((a, b) => b.price - a.price)[0]?.price;

    if (!buyordermax) {
        returnObject.isTradeable = false;
        returnObject.diff = 0
        return returnObject;
    }

    //amarr
    const amarrData = await axios.get(`https://esi.evetech.net/latest/markets/10000043/orders/?type_id=${id}`)
    const sellordermin = amarrData.data.filter((data) => !data.is_buy_order).sort((a, b) => a.price - b.price)[0]?.price;

    if (!sellordermin) {
        returnObject.isTradeable = false;
        returnObject.diff = 0
        return returnObject;
    }

    const diff = sellordermin - plusTenPercent(buyordermax);

    if (diff > 0) {
        returnObject.isTradeable = true;
        returnObject.diff = diff
    } else {
        returnObject.isTradeable = false;
        returnObject.diff = diff
    }

    return returnObject;
}

const filterOutBulk = async () => {
    const latest = await axios.get('https://esi.evetech.net/latest/markets/prices/');
    let typeIds = latest.data.map((data) => data.type_id);

    let tradeableids = [];

    // filter out bulky items
    console.log("Removing Bulkiest Items");
    const bar1 = new cliProgress.SingleBar({}, cliProgress.Presets.shades_classic);
    bar1.start(typeIds.length, 0);

    for (let i = 0; i < typeIds.length; i++) {
        bar1.update(i);
        const item = await removeBulkiest(typeIds[i]);
        if (item.isLight && !item.name.includes("Blueprint")) {
            tradeableids.push({ id: typeIds[i], isLight: true, volume: item.volume, name: item.name })
        }
    }
    bar1.stop();

    fs.writeFileSync("./light_item_ids.json", JSON.stringify(tradeableids));
    console.log("The file was saved!");
    console.log("File Created");

    return tradeableids;
}

const filterGoodMargin = async (tradeableids) => {
    let lightWithMargin = [];
    // filter out bad trades
    console.log(`Filtering Out Bad Trades`);
    const bar2 = new cliProgress.SingleBar({}, cliProgress.Presets.shades_classic);
    bar2.start(tradeableids.length, 0);

    for (let i = 0; i < tradeableids.length; i++) {
        bar2.update(i);
        const parsed = await parsePrices(tradeableids[i].id);
        if (parsed.isTradeable) {
            tradeableids[i].margin = parsed.diff
            lightWithMargin.push({
                id: tradeableids[i].id,
                margin: parsed.diff,
                name: tradeableids[i].name,
                volume: tradeableids[i].volume
            })
        }
    }
    bar2.stop();

    fs.writeFileSync("./light_item_good_margin.json", JSON.stringify(lightWithMargin));
}

const getGoodItems = async () => {
    console.log("Searching Files For Tradeable Ids");
    let tradeableids;

    if (fs.existsSync("./light_item_ids.json")) {
        console.log("File Found");
        const raw = fs.readFileSync("./light_item_ids.json", "utf-8");
        tradeableids = JSON.parse(raw);
    } else {
        console.log("File Not Found - Creating File");
        tradeableids = await filterOutBulk();
    }

    console.log("Searching For Margin Data In Files")
    if (fs.existsSync("./light_item_good_margin.json")) {
        console.log("File Found");
        const raw = fs.readFileSync("./light_item_good_margin.json", "utf-8");
        tradeableids = JSON.parse(raw);
    } else {
        console.log("File Not Found - Creating File");
        tradeableids = await filterGoodMargin(tradeableids);
    }

    // console.log(tradeableids);

    const sorted = tradeableids
        // .filter((item) => !item.name.includes("Blueprint"))
        .sort((a, b) => b.margin - a.margin);

    for(let i = 0; i < sorted.length; i++){
        const result = await axios.get(`https://esi.evetech.net/latest/markets/10000043/history/?type_id=${sorted[i].id}`)
        const recentData = result.data.pop();

        if(recentData == undefined){
            sorted[i].isTradeable = false;
            sorted[i].tradeVol = 0;
            sorted[i].margin = 0;
        }

        if(recentData?.date !== '2026-06-13'){
            sorted[i].isTradeable = false;
            sorted[i].tradeVol = 0;
            sorted[i].margin = 0;
            continue;
        }

        if(recentData?.date == '2026-06-13'){
            sorted[i].tradeVol = recentData.volume;
            sorted[i].margin = recentData.volume * sorted[i].margin;
        }

    }

    console.log(sorted.sort((a,b) => b.margin - a.margin));

}

for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] == "list") {
        getGoodItems();
    }
}