const expect = require('chai').expect;
const bitcoinJs = require('bitcoinjs-lib');
const rskUtils = require('../../../lib/rsk-utils');
const { ensure0x, retryWithCheck } = require('../../../lib/utils');
const CustomError = require('../../../lib/CustomError');
const { getBridge } = require('../../../lib/bridge-provider');
const { getBtcClient } = require('../../../lib/btc-client-provider');
const btcEthUnitConverter = require('@rsksmart/btc-eth-unit-converter');
const { getRskTransactionHelpers } = require('../../../lib/rsk-tx-helper-provider');

describe('@regression @bridge-methods Calling coinbase information methods', () => {
    let btcClient;
    let rskTxHelper;
    let rskTxHelpers;

    before(() => {
        btcClient = getBtcClient();
        rskTxHelpers = getRskTransactionHelpers();
        rskTxHelper = rskTxHelpers[0];
    });

    it('should work when calling Bridge coinbase related methods', async () => {
        try {
            const rskTxSenderAddress = await rskTxHelper.newAccountWithSeed('test');
            // Funding the `from` address to pay for fees
            await rskUtils.sendFromCow(
                rskTxHelper,
                rskTxSenderAddress,
                Number(btcEthUnitConverter.btcToWeis(0.1))
            );

            const blockHash = await btcClient.mine(1);
            // The bridge must know the btc block before the coinbase is registered, so the header
            // update has to be mined in an earlier rsk block than the registration tx.
            await rskUtils.waitAndUpdateBridge(rskTxHelper);

            const blockData = await btcClient.nodeClient.getBlock(blockHash[0], false);
            const block = bitcoinJs.Block.fromHex(blockData);
            const coinbaseTx = block.transactions[0];

            // Check coinbase tx hash is equals merkleroot
            expect(Buffer.from(coinbaseTx.getHash()).toString('hex')).equals(
                Buffer.from(block.merkleRoot).toString('hex')
            );

            const witnessReservedValue = Buffer.from(coinbaseTx.ins[0].witness[0]).toString('hex');

            // Remove witness from transaction
            const coinbaseTxWithoutWitness = bitcoinJs.Transaction.fromBuffer(
                Buffer.from(coinbaseTx.__toBuffer(undefined, undefined, false))
            );
            expect(Buffer.from(coinbaseTxWithoutWitness.getHash()).toString('hex')).equals(
                Buffer.from(coinbaseTx.getHash()).toString('hex')
            );

            const pmt = `0100000001${Buffer.from(coinbaseTx.getHash()).toString('hex')}0101`;

            const bridge = await getBridge(rskTxHelper.getClient());

            const registerBtcCoinbaseTransactionMethod =
                bridge.methods.registerBtcCoinbaseTransaction(
                    ensure0x(coinbaseTxWithoutWitness.toHex()),
                    ensure0x(blockHash[0]),
                    ensure0x(pmt),
                    ensure0x(witnessReservedValue),
                    ensure0x(witnessReservedValue)
                );

            const txReceipt = await rskUtils.sendTransaction(
                rskTxHelper,
                registerBtcCoinbaseTransactionMethod,
                rskTxSenderAddress
            );

            expect(txReceipt).not.to.be.null;

            const hash = ensure0x(blockHash[0]);

            const hasBtcBlockCoinbaseTransactionInformationMethod =
                bridge.methods.hasBtcBlockCoinbaseTransactionInformation(hash).call;

            const check = (resultSoFar, currentAttempts) => {
                console.log(
                    `Attempting to get the btc block coinbase information in the bridge for hash: ${hash}, attempt: ${currentAttempts}.`
                );
                return resultSoFar;
            };

            const { result: hasBtcBlockCoinbaseInformation } = await retryWithCheck(
                hasBtcBlockCoinbaseTransactionInformationMethod,
                check
            );

            expect(hasBtcBlockCoinbaseInformation).to.be.true;
        } catch (err) {
            throw new CustomError('registerBtcCoinbaseTransaction call failure', err);
        }
    });
});
