$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
trap {
    [void][Windows.MessageBox]::Show($_.Exception.Message, 'Hansam Settings')
    exit 1
}

$window = [Windows.Markup.XamlReader]::Parse(@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
 Title="Hansam Settings" Width="560" Height="628" MinWidth="450" MinHeight="360"
 WindowStartupLocation="CenterScreen" Background="White" Foreground="#191919"
 FontFamily="Segoe UI" FontSize="14" UseLayoutRounding="True">
 <Window.Resources>
  <Style TargetType="TextBlock">
   <Setter Property="TextWrapping" Value="Wrap"/>
  </Style>
  <Style TargetType="ButtonBase">
   <Setter Property="Background" Value="White"/>
   <Setter Property="BorderBrush" Value="#D6D6D6"/>
   <Setter Property="Padding" Value="14,8"/>
   <Setter Property="Cursor" Value="Hand"/>
   <Setter Property="Template">
    <Setter.Value>
     <ControlTemplate TargetType="ButtonBase">
      <Border Name="box" CornerRadius="6" Background="{TemplateBinding Background}"
       BorderThickness="1" BorderBrush="{TemplateBinding BorderBrush}">
       <StackPanel Orientation="Horizontal" HorizontalAlignment="Center" Margin="{TemplateBinding Padding}">
        <TextBlock Name="tick" Text="&#x2713;" Visibility="Collapsed" Margin="0,0,5,0"/>
        <ContentPresenter VerticalAlignment="Center"/>
       </StackPanel>
      </Border>
      <ControlTemplate.Triggers>
       <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="box" Property="BorderBrush" Value="#555555"/></Trigger>
       <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="box" Property="BorderBrush" Value="Black"/></Trigger>
       <Trigger Property="FontWeight" Value="SemiBold">
        <Setter TargetName="box" Property="BorderBrush" Value="Black"/>
        <Setter TargetName="box" Property="BorderThickness" Value="2"/>
        <Setter TargetName="tick" Property="Visibility" Value="Visible"/>
       </Trigger>
       <Trigger Property="IsEnabled" Value="False"><Setter TargetName="box" Property="Opacity" Value=".45"/></Trigger>
      </ControlTemplate.Triggers>
     </ControlTemplate>
    </Setter.Value>
   </Setter>
  </Style>
  <Style TargetType="Button" BasedOn="{StaticResource {x:Type ButtonBase}}" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"/>
 </Window.Resources>
 <ScrollViewer VerticalScrollBarVisibility="Auto">
  <StackPanel Margin="26,16,26,10">
   <TextBlock Text="Hansam Settings" FontSize="26" FontWeight="SemiBold"/>
   <TextBlock Text="Personal AI Software Engineer" Foreground="#666666"/>
   <Border Height="1" Background="#E6E6E6" Margin="0,12"/>
   <TextBlock Text="Reviewer" FontSize="19" FontWeight="SemiBold"/>
   <StackPanel Name="Editor">
    <TextBlock Text="Provider" Margin="0,10,0,6"/>
    <UniformGrid Columns="3" Name="Providers"/>
    <DockPanel Margin="0,12,0,5">
     <Button Name="Refresh" DockPanel.Dock="Right" Content="Refresh" Padding="10,3" FontSize="12"/>
     <TextBlock Text="Model" VerticalAlignment="Center"/>
    </DockPanel>
    <ComboBox Name="Model" IsEditable="True" Padding="9,7" IsTextSearchCaseSensitive="True"/>
    <TextBlock Text="Reasoning Effort" Margin="0,13,0,6"/>
    <WrapPanel Name="Efforts"/>
    <TextBox Name="Custom" Padding="7,4" ToolTip="Custom effort (lowercase letters)" Visibility="Collapsed"/>
    <TextBlock Name="Lookup" Foreground="#666666" FontSize="12" Margin="0,5,0,0"/>
   </StackPanel>
   <Border Height="1" Background="#E6E6E6" Margin="0,10"/>
   <TextBlock Text="Configuration file" FontWeight="SemiBold"/>
   <TextBlock Name="PathLabel" Foreground="#555555" FontSize="13"/>
   <TextBlock Name="Status" MinHeight="20" Margin="0,4"/>
   <DockPanel>
    <Button Name="Save" Content="Save Settings" DockPanel.Dock="Right" Background="#191919" Foreground="White" FontWeight="Bold"/>
    <Button Name="Reset" Content="Reset" HorizontalAlignment="Left"/>
   </DockPanel>
   <TextBlock Text="Local settings &#xB7; No AI token usage" HorizontalAlignment="Center" FontSize="12" Foreground="#777777" Margin="0,10,0,0"/>
  </StackPanel>
 </ScrollViewer>
</Window>
'@)
foreach ($name in 'Editor','Providers','Refresh','Model','Efforts','Custom','Lookup','PathLabel','Status','Save','Reset') {
    Set-Variable -Name $name -Value $window.FindName($name)
}

$node = (Get-Command node.exe -CommandType Application).Source
function Start-Helper($action, $inputJson) {
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = $node
    $info.WorkingDirectory = $PSScriptRoot
    $info.Arguments = "agents/settings.mjs $action"
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.StandardOutputEncoding = [Text.Encoding]::UTF8
    $info.RedirectStandardInput = $true
    $process = [Diagnostics.Process]::Start($info)
    $outputTask = $process.StandardOutput.ReadToEndAsync()
    if ($inputJson) {
        $bytes = [Text.Encoding]::UTF8.GetBytes($inputJson)
        $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    }
    $process.StandardInput.Close()
    return @{ Process = $process; Output = $outputTask }
}
function Read-Result($job) {
    try {
        $result = $job.Output.Result | ConvertFrom-Json
        if (!$result) { throw 'Check Node.js and reinstall Settings.' }
        if ($result.error) { throw $result.error }
        return $result
    } finally { $job.Process.Dispose() }
}

$auto = 'Default (Auto)'
$models = @()
$provider = 'native'
$effort = ''
$updating = $false
$resetPending = $false

function Get-Reviewer {
    $value = @{ provider = $provider }
    if ($provider -ne 'native') {
        if ($Model.Text -and $Model.Text -cne $auto) { $value.model = $Model.Text }
        if ($effort) { $value.effort = $effort }
    }
    return $value
}
function Test-Dirty {
    if (!$saved) { return $false }
    if ($resetPending) { return $saved.explicit }
    $value = Get-Reviewer
    foreach ($key in 'provider','model','effort') {
        if ([string]$value[$key] -cne [string]$saved.reviewer.$key) { return $true }
    }
    return $false
}
function Update-State {
    $Save.IsEnabled = Test-Dirty
    $Status.Text = if ($Save.IsEnabled) { 'Unsaved changes' } else { '' }
}
function New-Choice($label, $active, $handler) {
    $button = New-Object Windows.Controls.Button
    $button.Content = $label
    $button.Margin = '0,0,5,4'
    $button.Padding = '7,6'
    if ($active) { $button.FontWeight = 'SemiBold' }
    $button.Add_Click($handler)
    return $button
}
function Update-Efforts {
    $Efforts.Children.Clear()
    $Efforts.IsEnabled = $provider -ne 'native'
    $options = @()
    if ($provider -eq 'claude') { $options = $saved.claudeEfforts }
    if ($provider -eq 'codex') {
        $match = $models | Where-Object {
            $_.model -ceq $Model.Text -or ($_.isDefault -and (!$Model.Text -or $Model.Text -ceq $auto))
        }
        if ($match) { $options = $match.efforts }
    }
    $manual = $provider -eq 'codex' -and (!$options -or ($effort -and $options -cnotcontains $effort))
    $Custom.Visibility = if ($manual) { 'Visible' } else { 'Collapsed' }
    $script:updating = $true
    $Custom.Text = $effort
    $script:updating = $false
    foreach ($option in @('Default') + $options) {
        $selected = if ($option -ceq 'Default') { !$effort } else { $effort -ceq $option }
        $button = New-Choice $option $selected {
            $script:effort = if ($this.Content -ceq 'Default') { '' } else { $this.Content }
            Update-Efforts
            Update-State
        }
        [void]$Efforts.Children.Add($button)
    }
}
function Update-Models($text) {
    $script:updating = $true
    $Model.IsEnabled = $provider -ne 'native'
    $items = @($auto)
    if ($provider -eq 'codex') { $items += @($models | ForEach-Object { $_.model }) }
    if ($provider -eq 'claude') { $items += @('opus','sonnet','haiku') }
    $Model.ItemsSource = $items
    $Model.Text = $text
    $script:updating = $false
    Update-Efforts
}
function Show-Reviewer($value) {
    $script:provider = $value.provider
    $script:effort = [string]$value.effort
    foreach ($button in $Providers.Children) {
        $button.FontWeight = if ($button.Name -eq $provider) { 'SemiBold' } else { 'Normal' }
    }
    $text = if ($value.model) { $value.model } else { $auto }
    Update-Models $text
    Update-State
}

foreach ($label in 'Native','Codex','Claude Code') {
    $button = New-Choice $label $false {
        if ($this.Name -ne $provider) {
            $script:resetPending = $false
            Show-Reviewer @{ provider = $this.Name }
        }
    }
    $button.Name = $label.Split(' ')[0].ToLowerInvariant()
    [void]$Providers.Children.Add($button)
}
$Custom.Add_TextChanged({
    if (!$updating) {
        $script:effort = $Custom.Text
        $Efforts.Children[0].FontWeight = if ($effort) { 'Normal' } else { 'SemiBold' }
        Update-State
    }
})
$textProperty = [ComponentModel.DependencyPropertyDescriptor]::FromProperty(
    [Windows.Controls.ComboBox]::TextProperty, [Windows.Controls.ComboBox])
$textProperty.AddValueChanged($Model, {
    if (!$updating) {
        $script:effort = ''
        Update-Efforts
        Update-State
    }
})
$Reset.Add_Click({
    $script:resetPending = $true
    Show-Reviewer @{ provider = 'native' }
})
$Save.Add_Click({
    try {
        $value = $null
        if (!$resetPending) { $value = Get-Reviewer }
        $json = @{ version = $saved.version; reviewer = $value } | ConvertTo-Json -Compress
        $script:saved = Read-Result (Start-Helper save $json)
        $script:resetPending = $false
        Update-State
        $Status.Text = 'Settings saved'
    } catch { $Status.Text = $_.Exception.Message }
})

$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(150)
function Start-Refresh {
    $Lookup.Text = 'Checking Codex models...'
    $Refresh.IsEnabled = $false
    $script:query = Start-Helper models
    $timer.Start()
}
$timer.Add_Tick({
    if (!$query.Output.IsCompleted) { return }
    $timer.Stop()
    $Refresh.IsEnabled = $true
    try {
        $script:models = (Read-Result $query).models
        $Lookup.Text = "Codex: $($models.Count) models available"
    } catch {
        $script:models = @()
        $Lookup.Text = 'Codex unavailable. Enter a model and effort or use defaults.'
    }
    if ($provider -eq 'codex') { Update-Models $Model.Text }
})
$Refresh.Add_Click({ Start-Refresh })
$window.Add_Closing({
    param($sender, $eventArgs)
    if ((Test-Dirty) -and [Windows.MessageBox]::Show($window, 'Discard unsaved changes?', 'Hansam Settings', 'YesNo', 'Question', 'No') -ne 'Yes') {
        $eventArgs.Cancel = $true
        return
    }
    if ($timer.IsEnabled) {
        $timer.Stop()
        if (!$query.Process.HasExited) {
            & "$env:SystemRoot\System32\taskkill.exe" /PID $query.Process.Id /T /F | Out-Null
        }
        $query.Process.Dispose()
    }
})
try {
    $saved = Read-Result (Start-Helper load)
    $PathLabel.Text = $saved.path
    Show-Reviewer $saved.reviewer
    Start-Refresh
} catch {
    $Editor.IsEnabled = $Reset.IsEnabled = $Save.IsEnabled = $false
    $Status.Text = $_.Exception.Message
}
[void]$window.ShowDialog()
