package com.example.tvchat

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.tvchat.ui.ChatColors
import com.example.tvchat.ui.ChatScreen
import com.example.tvchat.ui.JoinScreen
import com.example.tvchat.ui.TvChatTheme
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {

    private val viewModel: ChatViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            TvChatTheme {
                AppRoot(viewModel)
            }
        }
    }
}

@Composable
fun AppRoot(viewModel: ChatViewModel) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    var server by remember { mutableStateOf(BuildConfig.DEFAULT_SERVER_URL) }
    var room by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("Мой телевизор") }
    var joinError by remember { mutableStateOf<String?>(null) }
    var inChat by remember { mutableStateOf(false) }

    LaunchedEffect(state.historyLoaded) {
        if (state.historyLoaded) inChat = true
    }

    Box(modifier = Modifier.fillMaxSize().background(ChatColors.Background)) {
        if (inChat) {
            ChatScreen(
                state = state,
                roomCode = room,
                onBack = {
                    viewModel.disconnect()
                    inChat = false
                },
                onSend = viewModel::sendText,
                onReact = viewModel::react,
                onTyping = viewModel::sendTyping,
            )
        } else {
            JoinScreen(
                defaultServer = server,
                defaultRoom = room,
                defaultName = name,
                onJoin = { s, r, n ->
                    server = s
                    room = r
                    name = n
                    val err = viewModel.connect(s, r, n)
                    joinError = err
                },
            )
        }

        joinError?.let { text ->
            LaunchedEffect(text) {
                delay(2800)
                joinError = null
            }
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 28.dp)
                    .background(ChatColors.Bad, RoundedCornerShape(12.dp))
                    .padding(horizontal = 20.dp, vertical = 12.dp),
            ) {
                Text(text = text, color = Color.White, fontSize = 16.sp)
            }
        }

        state.error?.let { text ->
            LaunchedEffect(text) {
                delay(2800)
                viewModel.dismissError()
            }
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 28.dp)
                    .background(ChatColors.Bad, RoundedCornerShape(12.dp))
                    .padding(horizontal = 20.dp, vertical = 12.dp),
            ) {
                Text(text = text, color = Color.White, fontSize = 16.sp)
            }
        }
    }
}
