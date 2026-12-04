const chai = require('chai');
const expect = chai.expect;
chai.use(require('chai-as-promised'));
const { getRskTransactionHelper } = require('../rsk-tx-helper-provider');
const { getBtcClient } = require('../btc-client-provider');
const { getBridge } = require('../bridge-provider');
const { assertContractCallFails, sendTransaction, waitAndUpdateBridge } = require('../rsk-utils');
const { ensure0x } = require('../utils');

let rskTxHelper;
let btcTxHelper;

const execute = (description, getRskHost) => {
    describe(description, function () {
        before(async () => {
            rskTxHelper = getRskTransactionHelper(getRskHost());
            btcTxHelper = getBtcClient();
        });

        it('Calling receiveHeaders method with regular user should not increment BTC blockchain size', async () => {
            const bridge = await getBridge(rskTxHelper.getClient());
            await waitAndUpdateBridge(rskTxHelper);

            const blockNumberInitial = await bridge.methods
                .getBtcBlockchainBestChainHeight()
                .call();
            const cowAddress = await rskTxHelper.newAccountWithSeed('cow');
            const blockHashes = await btcTxHelper.mine();
            const blockHeader = await btcTxHelper.getBlockHeader(blockHashes[0], false);

            const receiveHeadersMethodCall = bridge.methods.receiveHeaders([ensure0x(blockHeader)]);
            await assertContractCallFails(receiveHeadersMethodCall, { from: cowAddress });

            // web3 rejects a mined tx with status 0, and attaches the receipt to the error
            const sendError = await expect(
                sendTransaction(rskTxHelper, receiveHeadersMethodCall, cowAddress)
            ).to.be.rejected;
            expect(sendError.receipt.status).to.be.false;

            const blockNumberFinal = await bridge.methods.getBtcBlockchainBestChainHeight().call();
            expect(blockNumberInitial).to.be.equal(blockNumberFinal);
        });
    });
};

module.exports = {
    execute,
};
