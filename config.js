// Studio settings. Teams, courses and pars are NOT here: change those in the app, on the Setup tab.
export const CONFIG = {
  // Phones subscribe to this once in the free ntfy app, and it works for every round after that.
  ntfyTopic: 'golf-scramble-xfvne1yf00zf',

  // Firebase web settings. These are public by design, not passwords; firebase-rules.json is what protects the data.
  firebase: {
    apiKey: 'AIzaSyCuUB8kKzW0uoRuvDQFTpdkzyuCzWEwGAs',
    authDomain: 'max-batch.firebaseapp.com',
    databaseURL: 'https://max-batch-default-rtdb.firebaseio.com',
    projectId: 'max-batch',
    appId: '1:454878593778:web:7a699cc6a3651f5235066b'
  }
};
