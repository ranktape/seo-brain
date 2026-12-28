/**
 * Big places where a product gets its own page, and with it a link, by publishing something there. Nobody has to be
 * written to: there is a door, and a way in that is the same for everybody. Each address was opened and read on
 * 25 December 2026.
 */
export interface Door {
  /** what to do there, as a button says it */
  act: string;
  /** how products come to stand there, in one plain sentence */
  how: string;
  href: string;
}

export const DOORS: Record<string, Door> = {
  'wordpress.org': { act: 'Publish a plugin', how: 'Products stand here with a plugin. Your AI can build a small one.', href: 'https://wordpress.org/plugins/developers/add/' },
  'vercel.com': { act: 'Publish an integration', how: 'Products stand here with an integration in its marketplace.', href: 'https://vercel.com/docs/integrations/create-integration' },
  'shopify.com': { act: 'Publish an app', how: 'Products stand here with an app in its app store.', href: 'https://shopify.dev/docs/apps/launch' },
  'zapier.com': { act: 'Publish an integration', how: 'Products stand here once they connect to Zapier.', href: 'https://docs.zapier.com/integrations/quickstart/build-integration' },
  'make.com': { act: 'Publish an app', how: 'Products stand here once they connect to Make.', href: 'https://developers.make.com/custom-apps-documentation' },
  'n8n.io': { act: 'Publish a node', how: 'Products stand here with a node of their own.', href: 'https://docs.n8n.io/connect/create-nodes/deploy-your-node/submit-community-nodes' },
  'hubspot.com': { act: 'Publish an app', how: 'Products stand here with an app in its marketplace.', href: 'https://developers.hubspot.com/docs/apps/developer-platform/list-apps/listing-your-app/app-marketplace-listing-requirements' },
  'atlassian.com': { act: 'Publish an app', how: 'Products stand here with an app in its marketplace.', href: 'https://developer.atlassian.com/platform/marketplace/listing-forge-apps/' },
  'bigcommerce.com': { act: 'Publish an app', how: 'Products stand here with an app in its marketplace.', href: 'https://docs.bigcommerce.com/developer/docs/integrations/apps/introduction' },
  'slack.com': { act: 'Publish an app', how: 'Products stand here with an app in its marketplace.', href: 'https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements/' },
  'notion.so': { act: 'Publish a connection', how: 'Products stand here with a connection in its marketplace.', href: 'https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing' },
  'webflow.com': { act: 'Publish an app', how: 'Products stand here with an app in its marketplace.', href: 'https://developers.webflow.com/apps/docs/marketplace-guidelines' },
  'framer.com': { act: 'Publish a plugin', how: 'Products stand here with a plugin or a template.', href: 'https://www.framer.com/developers/publishing' },
  'figma.com': { act: 'Publish a plugin', how: 'Products stand here with a plugin in its community.', href: 'https://help.figma.com/hc/en-us/articles/360042293394-Publish-classic-plugins-to-the-Figma-Community' },
  'raycast.com': { act: 'Publish an extension', how: 'Products stand here with an extension in its store.', href: 'https://developers.raycast.com/basics/publish-an-extension' },
  'obsidian.md': { act: 'Publish a plugin', how: 'Products stand here with a plugin.', href: 'https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin' },
  'mozilla.org': { act: 'Publish an add-on', how: 'Products stand here with a Firefox add-on.', href: 'https://extensionworkshop.com/documentation/publish/submitting-an-add-on/' },
  'visualstudio.com': { act: 'Publish an extension', how: 'Products stand here with an extension for VS Code.', href: 'https://code.visualstudio.com/api/working-with-extensions/publishing-extension' },
  'brew.sh': { act: 'Add your app', how: 'Homebrew lists apps and tools people install on a Mac.', href: 'https://docs.brew.sh/Adding-Software-to-Homebrew' },
  'npmjs.com': { act: 'Publish a package', how: 'Products stand here with a package others can install.', href: 'https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/' },
  'g2.com': { act: 'Make your profile', how: 'Every product can have a profile here, and buyers compare on it.', href: 'https://www.g2.com/get-started/create-a-profile' },
  'trustpilot.com': { act: 'Make your profile', how: 'Every business can have a profile here. Never write or buy a review.', href: 'https://business.trustpilot.com/' },
  'saashub.com': { act: 'List your product', how: 'Every software product can be listed here.', href: 'https://www.saashub.com/services/submit' },
  'uneed.best': { act: 'List your product', how: 'New tools are listed here.', href: 'https://www.uneed.best/submit-a-tool' },
  'fazier.com': { act: 'Launch there', how: 'New products are launched here.', href: 'https://fazier.com/submit' },
  'betalist.com': { act: 'List your product', how: 'New startups are listed here.', href: 'https://betalist.com/submissions/new' },
  'devhunt.org': { act: 'Launch your tool', how: 'New tools for developers are launched here.', href: 'https://devhunt.org/account/tools/new' },
  'openalternative.co': { act: 'List your project', how: 'Open source products are listed here.', href: 'https://openalternative.co/submit' },
};
