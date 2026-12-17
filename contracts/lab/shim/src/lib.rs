//! `#[contracttype]` derives on-chain (XDR) conversions for a contract's types. The Lab runs the rule
//! in the browser, where those conversions are never used, so the attribute leaves the item as written.
use proc_macro::TokenStream;

#[proc_macro_attribute]
pub fn contracttype(_attr: TokenStream, item: TokenStream) -> TokenStream {
    item
}
