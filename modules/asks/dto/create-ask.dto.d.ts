export declare class CreateAskDto {
    catNumber: number;
    cats: number[];
    network: 'mainnet' | 'testnet3' | 'testnet4' | 'signet' | 'regtest';
    askSats: number;
    payTo: string;
    catTxid: string;
    catVout: number;
    ordinalsAddress: string;
}
