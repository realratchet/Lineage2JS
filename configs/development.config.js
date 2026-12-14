const { createConfigBundle, createConfigWorker } = require("./create-config");
const path = require("path");
const process = require("process");

const argOutdir = process.argv.findIndex(x => x === "--outdir");
const dirOutput = argOutdir === -1 ? null : path.resolve(__dirname, process.argv[argOutdir + 1]);

const bundleConfigs = {
    mode: "development",
    devtool: "source-map",
    minimize: false,
    httpAssets: process.env.HTTP_ASSETS === "1",
    copyServedAssets: true,
    defaultLoginServer: process.env.LOGIN_SERVER ?? "",
    dirOutput
};

module.exports = [createConfigBundle(bundleConfigs), createConfigWorker(bundleConfigs)];
